console.log("Webhook payload:", {
  object: "whatsapp_business_account",
  entry: [
    {
      id: "1008251638671514",
      time: 1797976083,
      changes: [
        {
          field: "message_template_status_update",
          value: {
            event: "APPROVED",
            message_template_id: 2118178725555221,
            message_template_name: "propagando_navidena",
            message_template_language: "es_EC",
            reason: "NONE",
            message_template_category: "MARKETING",
          },
        },
      ],
    },
  ],
});
