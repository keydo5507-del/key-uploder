const { Telegraf, Markup } = require('telegraf');
const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const path = require('path');
const os = require('os');
const config = require('../config');

const bot = new Telegraf(config.BOT_TOKEN);
const TEMP = os.tmpdir();

// Waktu mulai instance (untuk uptime di serverless)
const START_TIME = Date.now();

function isOwner(userId) {
  return config.OWNER_ID.map(Number).includes(Number(userId));
}

function formatUptime(ms) {
  const sec = Math.floor(ms / 1000);
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const parts = [];
  if (d) parts.push(`${d}h`);
  if (h) parts.push(`${h}j`);
  if (m) parts.push(`${m}m`);
  parts.push(`${s}d`);
  return parts.join(' ');
}

/**
 * Cek apakah user sudah join channel wajib.
 * Owner selalu lolos.
 */
async function checkJoined(ctx) {
  if (isOwner(ctx.from.id)) return true;

  const channel = config.CHANNEL_ID;
  if (!channel || channel === '@your_channel') {
    // Jika belum di-set, anggap sudah join (biar bot tetap bisa dipakai)
    return true;
  }

  try {
    const member = await ctx.telegram.getChatMember(channel, ctx.from.id);
    const status = member.status;
    return ['creator', 'administrator', 'member', 'restricted'].includes(status);
  } catch (e) {
    // Bot mungkin belum jadi admin di channel → biarkan lewat agar tidak lock total
    console.warn('checkJoined error:', e.message);
    return true;
  }
}

async function forceJoinMessage(ctx) {
  const text =
    `🚫 <b>Akses Ditolak</b>\n\n` +
    `join dulu tolol enak ae lu bangsat.\n\n` +
    `pencet kalo dah join, tekan /start lagi.`;

  const keyboard = Markup.inlineKeyboard([
    [Markup.button.url('😘CHANEL KEY GANTENG', config.CHANNEL_URL)],
    [Markup.button.callback('✌PENCET SINI KALO DAH JOIN SAYANG', 'check_join')],
  ]);

  try {
    await ctx.reply(text, { parse_mode: 'HTML', ...keyboard });
  } catch (e) {
    await ctx.reply(text, { parse_mode: 'HTML' });
  }
}

/**
 * Upload ke Catbox dengan header yang lebih mirip browser
 * untuk mengurangi kemungkinan 412 dari filter IP datacenter.
 */
async function uploadToCatbox(filePath, fileName) {
  const form = new FormData();
  form.append('reqtype', 'fileupload');
  form.append('fileToUpload', fs.createReadStream(filePath), {
    filename: fileName || path.basename(filePath),
    contentType: 'application/octet-stream',
  });
  if (config.USERHASH) form.append('userhash', config.USERHASH);

  const res = await axios.post('https://catbox.moe/user/api.php', form, {
    headers: {
      ...form.getHeaders(),
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept': '*/*',
      'Origin': 'https://catbox.moe',
      'Referer': 'https://catbox.moe/',
    },
    maxContentLength: Infinity,
    maxBodyLength: Infinity,
    timeout: 120000,
    validateStatus: () => true,
  });

  if (res.status === 412) {
    throw new Error('412 Precondition Failed');
  }
  if (res.status !== 200) {
    throw new Error(`HTTP ${res.status}: ${String(res.data || '').slice(0, 100)}`);
  }

  const result = String(res.data || '').trim();
  if (!result.startsWith('https://')) {
    throw new Error(result || 'Upload gagal ke Catbox');
  }
  return result;
}

/**
 * Fallback Litterbox (temporary, max 1GB)
 */
async function uploadToLitterbox(filePath, fileName, time = '72h') {
  const form = new FormData();
  form.append('reqtype', 'fileupload');
  form.append('time', time);
  form.append('fileToUpload', fs.createReadStream(filePath), {
    filename: fileName || path.basename(filePath),
    contentType: 'application/octet-stream',
  });

  const res = await axios.post('https://litterbox.catbox.moe/resources/internals/api.php', form, {
    headers: {
      ...form.getHeaders(),
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept': '*/*',
    },
    maxContentLength: Infinity,
    maxBodyLength: Infinity,
    timeout: 120000,
  });

  const result = String(res.data || '').trim();
  if (!result.startsWith('https://')) {
    throw new Error(result || 'Upload gagal ke Litterbox');
  }
  return result;
}

async function smartUpload(filePath, fileName) {
  try {
    return { url: await uploadToCatbox(filePath, fileName), service: 'Catbox' };
  } catch (err) {
    console.warn('Catbox gagal → fallback Litterbox:', err.message);
    const url = await uploadToLitterbox(filePath, fileName, '72h');
    return { url, service: 'Litterbox (72h)' };
  }
}

function getFile(msg) {
  if (msg.photo) {
    const p = msg.photo[msg.photo.length - 1];
    return { id: p.file_id, name: `${p.file_id}.jpg`, size: p.file_size || 0, type: 'Foto' };
  }
  if (msg.video) return { id: msg.video.file_id, name: msg.video.file_name || 'video.mp4', size: msg.video.file_size || 0, type: 'Video' };
  if (msg.document) return { id: msg.document.file_id, name: msg.document.file_name || 'file', size: msg.document.file_size || 0, type: 'Dokumen' };
  if (msg.audio) return { id: msg.audio.file_id, name: msg.audio.file_name || 'audio.mp3', size: msg.audio.file_size || 0, type: 'Audio' };
  if (msg.voice) return { id: msg.voice.file_id, name: 'voice.ogg', size: msg.voice.file_size || 0, type: 'Voice' };
  if (msg.animation) return { id: msg.animation.file_id, name: msg.animation.file_name || 'anim.gif', size: msg.animation.file_size || 0, type: 'GIF' };
  if (msg.sticker) return { id: msg.sticker.file_id, name: 'sticker.webp', size: msg.sticker.file_size || 0, type: 'Sticker' };
  return null;
}

function notifyOwner(ctx, url, info, service) {
  const from = ctx.from?.username ? `@${ctx.from.username}` : (ctx.from?.first_name || 'User');
  const size = info.size ? `${(info.size / 1024 / 1024).toFixed(2)} MB` : '-';
  const text =
    `🔔 <b>Upload dari Bot</b>\n\n` +
    `👤 ${from}\n` +
    `📁 ${info.type}\n` +
    `📦 ${size}\n` +
    `☁️ ${service}\n` +
    `🔗 ${url}`;

  for (const id of config.OWNER_ID) {
    if (Number(id) === Number(ctx.from?.id)) continue;
    ctx.telegram.sendMessage(id, text, { parse_mode: 'HTML' }).catch(() => {});
  }
}

// ====================== /start ======================
bot.start(async (ctx) => {
  const joined = await checkJoined(ctx);
  if (!joined) return forceJoinMessage(ctx);

  const user = ctx.from;
  const name = [user.first_name, user.last_name].filter(Boolean).join(' ') || 'User';
  const username = user.username ? `@${user.username}` : '-';
  const role = isOwner(user.id) ? 'Owner' : 'Free';
  const uptime = formatUptime(Date.now() - START_TIME);

  const caption =
    `✨ <b>selamat datang di bot upload key!</b>\n\n` +
    `━━━━━━━━━━━━━━━━\n` +
    `👤 <b>Nama</b> : ${name}\n` +
    `🆔 <b>ID</b> : <code>${user.id}</code>\n` +
    `🔗 <b>Username</b> : ${username}\n` +
    `💎 <b>Role</b> : <b>${role}</b>\n` +
    `━━━━━━━━━━━━━━━━\n` +
    `⏱ <b>Uptime</b> : <code>${uptime}</code>\n` +
    `🖥 <b>Run di</b> : <code>${config.RUN_LOCATION}</code>\n` +
    `━━━━━━━━━━━━━━━━\n\n` +
    `Kirim <b>foto | video | dokumen</b> ke bot gw\n` +
    `nanti otomatis dapat link catbox meki.\n\n` +
    `📌 LIAT ANJING MENTOK NYA BERAPA: <b>200 MB</b>`;

  const keyboard = Markup.inlineKeyboard([
    [
      Markup.button.url('📢 Channel', config.CHANNEL_URL),
      Markup.button.url('👑 Owner', config.OWNER_URL),
    ],
  ]);

  try {
    await ctx.replyWithPhoto(config.START_PHOTO, {
      caption,
      parse_mode: 'HTML',
      ...keyboard,
    });
  } catch (e) {
    await ctx.reply(caption, { parse_mode: 'HTML', ...keyboard });
  }
});

bot.help((ctx) => {
  ctx.reply('lu upload apa yang lu mau nanti jadi link catbox.');
});

// Tombol "Saya Sudah Join"
bot.action('check_join', async (ctx) => {
  await ctx.answerCbQuery();
  const joined = await checkJoined(ctx);
  if (joined) {
    await ctx.deleteMessage().catch(() => {});
    // Kirim ulang pesan start
    const user = ctx.from;
    const name = [user.first_name, user.last_name].filter(Boolean).join(' ') || 'User';
    const username = user.username ? `@${user.username}` : '-';
    const role = isOwner(user.id) ? 'Owner' : 'Free';
    const uptime = formatUptime(Date.now() - START_TIME);

    const caption =
      `✨ <b>selamat datang di bot upload key!</b>\n\n` +
      `━━━━━━━━━━━━━━━━\n` +
      `👤 <b>Nama</b> : ${name}\n` +
      `🆔 <b>ID</b> : <code>${user.id}</code>\n` +
      `🔗 <b>Username</b> : ${username}\n` +
      `💎 <b>Role</b> : <b>${role}</b>\n` +
      `━━━━━━━━━━━━━━━━\n` +
      `⏱ <b>Uptime</b> : <code>${uptime}</code>\n` +
      `🖥 <b>Run di</b> : <code>${config.RUN_LOCATION}</code>\n` +
      `━━━━━━━━━━━━━━━━\n\n` +
      `Kirim <b>foto | video | dokumen</b> ke bot gw\n` +
      `nanti otomatis dapat link catbox meki.\n\n` +
      `📌 LIAT ANJING MENTOK NYA BERAPA: <b>200 MB</b>`;

    const keyboard = Markup.inlineKeyboard([
      [
        Markup.button.url('📢 Channel', config.CHANNEL_URL),
        Markup.button.url('👑 Owner', config.OWNER_URL),
      ],
    ]);

    try {
      await ctx.replyWithPhoto(config.START_PHOTO, {
        caption,
        parse_mode: 'HTML',
        ...keyboard,
      });
    } catch (e) {
      await ctx.reply(caption, { parse_mode: 'HTML', ...keyboard });
    }
  } else {
    await ctx.answerCbQuery('Kamu belum join channel!', { show_alert: true });
  }
});

// ====================== Upload handler ======================
bot.on(['photo', 'video', 'document', 'audio', 'voice', 'animation', 'sticker'], async (ctx) => {
  // Force join dulu
  const joined = await checkJoined(ctx);
  if (!joined) return forceJoinMessage(ctx);

  let statusMsg = null;
  let filePath = null;

  try {
    const info = getFile(ctx.message);
    if (!info) return ctx.reply('❌ lu ngirim apa memek bokep?.');
    if (info.size > config.MAX_FILE_SIZE) return ctx.reply('❌ woy tolol liat batas nya memek.\nMaksimal 200 MB.');

    statusMsg = await ctx.reply('⏳ UPLOAD KE SERVER KEY.......');

    const fileLink = await ctx.telegram.getFileLink(info.id);
    filePath = path.join(TEMP, info.name);

    const res = await axios({
      url: fileLink.href,
      responseType: 'stream',
      timeout: 60000,
    });

    const writer = fs.createWriteStream(filePath);
    res.data.pipe(writer);
    await new Promise((resolve, reject) => {
      writer.on('finish', resolve);
      writer.on('error', reject);
    });

    const { url, service } = await smartUpload(filePath, info.name);
    try { fs.unlinkSync(filePath); } catch (e) {}
    filePath = null;

    const sizeText = info.size ? `${(info.size / 1024 / 1024).toFixed(2)} MB` : '-';

    await ctx.telegram.editMessageText(
      ctx.chat.id,
      statusMsg.message_id,
      null,
      `✅ <b>selesai ni upload nya</b>\n\n` +
      `📁 ${info.type}\n` +
      `📦 ${sizeText}\n` +
      `☁️ ${service}\n\n` +
      `🔗 ${url}`,
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([
          [Markup.button.url('🔗 Buka Link', url)],
          [Markup.button.callback('🗑 Hapus Pesan', `del_${statusMsg.message_id}`)],
        ]),
      }
    );

    notifyOwner(ctx, url, info, service);

  } catch (err) {
    if (filePath) try { fs.unlinkSync(filePath); } catch (e) {}
    const msg = `❌ gagal upload\n<code>${err.message}</code>`;
    if (statusMsg) {
      try {
        await ctx.telegram.editMessageText(ctx.chat.id, statusMsg.message_id, null, msg, { parse_mode: 'HTML' });
      } catch (e) {
        await ctx.reply(msg, { parse_mode: 'HTML' });
      }
    } else {
      await ctx.reply(msg, { parse_mode: 'HTML' });
    }
  }
});

bot.action(/del_(\d+)/, async (ctx) => {
  try {
    await ctx.telegram.deleteMessage(ctx.chat.id, parseInt(ctx.match[1]));
    await ctx.answerCbQuery('Pesan dihapus');
  } catch (e) {
    await ctx.answerCbQuery('Gagal menghapus');
  }
});

module.exports = async (req, res) => {
  try {
    if (req.method === 'POST') await bot.handleUpdate(req.body);
    res.status(200).send('OK');
  } catch (err) {
    console.error(err);
    res.status(500).send('Error');
  }
};
