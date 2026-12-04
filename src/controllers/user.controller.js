import mongoose from "mongoose";
import User from "../models/user.model.js";
import RefreshSession from "../models/refreshSession.model.js";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";

const ACCESS_TOKEN_TTL = "15m";
const REFRESH_TOKEN_TTL = "5d";
const REFRESH_TOKEN_TTL_MS = 5 * 24 * 60 * 60 * 1000;

const emitirAccessToken = (usuario) =>
  jwt.sign(
    { id: usuario._id, name: usuario.name, role: usuario.role },
    process.env.JWT_SECRET,
    { expiresIn: ACCESS_TOKEN_TTL },
  );

const emitirRefreshToken = async (usuario) => {
  const sessionId = new mongoose.Types.ObjectId();
  const refreshToken = jwt.sign(
    { userId: usuario._id, sid: sessionId },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: REFRESH_TOKEN_TTL },
  );

  const tokenHash = await bcrypt.hash(refreshToken, 10);

  await RefreshSession.create({
    _id: sessionId,
    userId: usuario._id,
    tokenHash,
    expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
  });

  return refreshToken;
};

const setAuthCookies = (res, accessToken, refreshToken) => {
  const secure = process.env.NODE_ENV === "production";

  res.cookie("token", accessToken, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    maxAge: 15 * 60 * 1000,
  });

  res.cookie("refreshToken", refreshToken, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    maxAge: REFRESH_TOKEN_TTL_MS,
  });
};

const clearAuthCookies = (res) => {
  res.clearCookie("token");
  res.clearCookie("refreshToken");
};

export const getAllUsers = async (req, res) => {
  try {
    const usuarios = await User.find();

    if (!usuarios || usuarios.length === 0) {
      const error = new Error("No se encontraron usuarios");
      error.status = 404;
      throw error;
    }

    res
      .status(200)
      .json({ success: true, message: "Usuarios entregados", usuarios });
  } catch (error) {
    next(error);
    /*res
      .status(500)
      .json({
        success: false,
        message: "Listado de Usuarios no entregados",
        data: error.message,
      });*/
  }
};

export const loginUser = async (req, res) => {
  const { nameUser, password } = req.body;
  try {
    const usuario = await User.findOne({ nameUser });

    if (!usuario) {
      return res
        .status(400)
        .json({ success: false, message: "Usuario no encontrado" });
    }

    const match = await bcrypt.compare(password, usuario.password);
    if (!match) {
      return res.status(401).json({ error: "Credenciales inválidas" });
    }

    const accessToken = emitirAccessToken(usuario);
    const refreshToken = await emitirRefreshToken(usuario);

    setAuthCookies(res, accessToken, refreshToken);

    res
      .status(200)
      .json({ success: true, message: "Login Exitoso", data: usuario });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: err.message });
  }
};

export const refreshAccessToken = async (req, res) => {
  const incomingRefreshToken = req.cookies.refreshToken;

  if (!incomingRefreshToken) {
    // 403 (no 401) a propósito: el frontend usa 401 como señal de "intenta un refresh",
    // y esta ruta es la del refresh en sí — si respondiera 401, el interceptor
    // intentaría refrescar el refresh y se cuelga esperando una promesa que nadie resuelve.
    return res.status(403).json({ error: "Refresh token no encontrado" });
  }

  let payload;
  try {
    payload = jwt.verify(incomingRefreshToken, process.env.JWT_REFRESH_SECRET);
    console.log(payload);
  } catch (error) {
    clearAuthCookies(res);
    return res.status(403).json({ error: "Refresh token inválido o expirado" });
  }

  try {
    const session = await RefreshSession.findById(payload.sid);

    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      clearAuthCookies(res);
      return res.status(403).json({ error: "Sesión inválida o revocada" });
    }

    const coincide = await bcrypt.compare(
      incomingRefreshToken,
      session.tokenHash,
    );
    if (!coincide) {
      // el token no coincide con el hash guardado: posible robo/reuso, se revoca por seguridad
      session.revokedAt = new Date();
      await session.save();
      clearAuthCookies(res);
      return res.status(403).json({ error: "Refresh token inválido" });
    }

    const usuario = await User.findById(payload.userId);
    if (!usuario) {
      return res.status(404).json({ error: "Usuario no encontrado" });
    }

    // Rotación: se revoca la sesión usada y se emite una nueva pareja de tokens
    session.revokedAt = new Date();
    await session.save();

    const accessToken = emitirAccessToken(usuario);
    const nuevoRefreshToken = await emitirRefreshToken(usuario);

    setAuthCookies(res, accessToken, nuevoRefreshToken);

    res.status(200).json({ success: true });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const logoutUser = async (req, res) => {
  const refreshToken = req.cookies.refreshToken;

  if (refreshToken) {
    const payload = jwt.decode(refreshToken);
    if (payload?.sid) {
      try {
        await RefreshSession.updateOne(
          { _id: payload.sid },
          { revokedAt: new Date() },
        );
      } catch (error) {
        console.error("Error revocando sesión:", error.message);
      }
    }
  }

  clearAuthCookies(res);
  res.json({ message: "Sesión cerrada correctamente" });
};

export const registerUser = async (req, res) => {
  const { nameUser, password, name, role } = req.body;
  const hashedPassword = await bcrypt.hash(password, 10);

  if (!password || password === "") {
    return res
      .status(400)
      .json({ success: false, message: "La contraseña no puede estar vacía" });
  }

  try {
    const usuario = await User.create({
      nameUser,
      password: hashedPassword,
      name,
      role: role || undefined,
    });
    res
      .status(201)
      .json({ success: true, message: "Registro exitoso", data: usuario });
  } catch (err) {
    res
      .status(500)
      .json({ success: false, message: "Error al registrar", data: err });
  }
};

export const dashboard = async (req, res) => {
  res.json({ name: req.user.name, role: req.user.role });
};
