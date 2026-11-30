module.exports = {
  BOT_TOKEN: process.env.BOT_TOKEN || '9150589058:AAEn8QApjakxYdSH6RvTGJBoRV2JxphN-Qc',
  OWNER_ID: [1287248627],
  USERHASH: process.env.USERHASH || '700824b02661458ef396ff667',
  MAX_FILE_SIZE: 200 * 1024 * 1024,

  // Foto banner saat /start (link Catbox)
  START_PHOTO: process.env.START_PHOTO || 'https://files.catbox.moe/174bac.jpg',

  // Channel yang wajib di-join (username tanpa @ atau ID numerik -100xxxx)
  // WAJIB diisi agar force-join bekerja
  CHANNEL_ID: process.env.CHANNEL_ID || '-1003996083723',
  CHANNEL_URL: process.env.CHANNEL_URL || 'https://t.me/keychscam',

  // Link tombol Owner
  OWNER_URL: process.env.OWNER_URL || 'https://t.me/makloooampos',

  // Nama lokasi bot (tampil di /start)
  RUN_LOCATION: process.env.RUN_LOCATION || 'Vercel (Serverless)',
};
