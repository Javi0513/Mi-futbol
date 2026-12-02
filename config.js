window.APP_CONFIG={
  supabaseUrl:'https://zsbygyahqtgxfvofplbl.supabase.co',
  supabaseAnonKey:'sb_publishable_I_YH9i3GbMvPwCoq9zSIFQ_6uXatcPB',
  legalNombre:'Francisco Javier Casado García',
  legalNif:'15471491N',
  legalDir:'Granada, España',
  contactEmail:'mifutboljv32@gmail.com',
  // v11.29: la app ya es pública en Google Play: allí no se puede cobrar con Stripe (norma de pagos de Google).
  // El Pro se paga en la web. Para volver a mostrar el pago en Android, quita esta línea.
  ocultarPagoAndroid:true,
  // v11.90: intro navideña hasta esta fecha (incluida). Después vuelve sola la intro rápida normal.
  // Para quitar la Navidad antes, borra esta línea.
  navidadHasta:'2027-01-07',
  proUrl:'https://buy.stripe.com/00w4gz4S06fBaMC2NAcbC00',
  // Pro mensual (v11.18): 4,99 €/mes, misma suscripción y mismo webhook que el anual
  proUrlMes:'https://buy.stripe.com/fZu14n5W4fQbaMCewicbC09',
  portalUrl:'https://billing.stripe.com/p/login/00w4gz4S06fBaMC2NAcbC00',
  // Plan para clubes (v8.9): un enlace de pago de Stripe por cada pack anual
  clubPacks:[
    {plazas:5, precio:'149', url:'https://buy.stripe.com/7sY6oH3NWavR3kaewicbC01'},
    {plazas:10, precio:'259', url:'https://buy.stripe.com/4gM00j3NW7jF7Aq5ZMcbC02'},
    {plazas:15, precio:'385', url:'https://buy.stripe.com/6oU5kDgAIeM77AqdsecbC08'},
    {plazas:20, precio:'459', url:'https://buy.stripe.com/14A28r3NWfQb2g687UcbC03'},
    {plazas:30, precio:'599', url:'https://buy.stripe.com/cNi8wP1FO0Vh9Iybk6cbC04'}
  ]
};
