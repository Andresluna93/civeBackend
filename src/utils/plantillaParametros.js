// Arma los parámetros de header y body según cómo está definida la plantilla en Meta
// (plantilla.components, tal como la guarda sincronizarPlantillas).

const FORMATOS_MEDIA = { IMAGE: "image", VIDEO: "video", DOCUMENT: "document" };

// "Hola {{1}} y {{2}}" -> ["1", "2"]   |   "Hola {{nombre}}" -> ["nombre"]
const obtenerVariables = (texto = "") =>
  [...texto.matchAll(/\{\{\s*([^}\s]+)\s*\}\}/g)].map((m) => m[1]);

export const obtenerFormatoMediaHeader = (plantilla) => {
  const header = (plantilla.components || []).find((c) => c.type === "HEADER");
  return FORMATOS_MEDIA[header?.format] || null;
};

/**
 * @param plantilla  documento Plantilla (con components)
 * @param variables  objeto { columna: valor } (p. ej. una fila del CSV sin telefono)
 * @param mediaId    id de media subido a la Cloud API (solo si el header es IMAGE/VIDEO/DOCUMENT)
 * @returns { headerParametros, bodyParametros }
 */
export const construirParametros = (plantilla, variables = {}, mediaId) => {
  const componentes = plantilla.components || [];
  const header = componentes.find((c) => c.type === "HEADER");
  const body = componentes.find((c) => c.type === "BODY");

  // Variables posicionales ({{1}}, {{2}}...): se toman en el orden de las columnas,
  // primero las del header y luego las del body.
  const valoresEnOrden = Object.values(variables).map((v) => String(v ?? "").trim());
  let siguiente = 0;

  const armarTextos = (texto) => {
    const nombres = obtenerVariables(texto);
    const posicional = nombres.every((n) => /^\d+$/.test(n));

    return nombres.map((nombre) => {
      if (posicional) {
        if (siguiente >= valoresEnOrden.length) {
          throw new Error(
            `La plantilla '${plantilla.name}' espera más variables de las que se enviaron`,
          );
        }
        return { type: "text", text: valoresEnOrden[siguiente++] };
      }

      // Variables con nombre ({{nombre}}): se busca la columna con ese mismo nombre
      const valor = variables[nombre];
      if (valor === undefined || valor === null || String(valor).trim() === "") {
        throw new Error(`Falta la variable '${nombre}' para la plantilla '${plantilla.name}'`);
      }
      return { type: "text", parameter_name: nombre, text: String(valor).trim() };
    });
  };

  let headerParametros = [];
  const formatoMedia = FORMATOS_MEDIA[header?.format];

  if (formatoMedia) {
    if (!mediaId) {
      throw new Error(
        `La plantilla '${plantilla.name}' tiene un header ${header.format} y no hay mediaId`,
      );
    }
    headerParametros = [{ type: formatoMedia, [formatoMedia]: { id: mediaId } }];
  } else if (header?.format === "TEXT") {
    headerParametros = armarTextos(header.text);
  }

  const bodyParametros = armarTextos(body?.text);

  return { headerParametros, bodyParametros };
};
