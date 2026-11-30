const { Telegraf, Markup } = require('telegraf');
const axios = require('axios');
const FormData = require('form-data');
const fs = require('fs');
const path = require('path');
const os = require('os');
const config = require('../config');

const bot = new Telegraf(config.BOT_TOKEN);
const TEMP = os.tmpdir();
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

async function checkJoined(ctx) {
  if (isOwner(ctx.from.id)) return true;
  const channel = config.CHANNEL_ID;
  if (!channel || channel === '@your_channel') return true;
  try {
    const member = await ctx.telegram.getChatMember(channel, ctx.from.id);
    return ['creator', 'administrator', 'member', 'restricted'].includes(member.status);
  } catch (e) {
    return true;
  }
}

async function forceJoinMessage(ctx) {
  const text =
    `🚫 <b>JOIN CHANEL OWNER DULU</b>\n\n` +
    `SUPPORT OWNER BOT INI DENGAN JOIN CHANEL NYA\n\n` +
    `SESUDAH JOIN, TEKAN /START LAGI.`;
  const keyboard = Markup.inlineKeyboard([
    [Markup.button.url('📢 JOIN CHANEL OWNER', config.CHANNEL_URL)],
    [Markup.button.callback('✅ CEK JOIN SAYA', 'check_join')],
  ]);
  await ctx.reply(text, { parse_mode: 'HTML', ...keyboard }).catch(() => {});
}

// ========== UPLOAD HOSTS ==========

async function uploadTo0x0(filePath, fileName) {
  const form = new FormData();
  form.append('file', fs.createReadStream(filePath), fileName || 'file');

  const res = await axios.post('https://0x0.st', form, {
    headers: {
      ...form.getHeaders(),
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    },
    maxContentLength: Infinity,
    maxBodyLength: Infinity,
    timeout: 120000,
    validateStatus: () => true,
  });

  if (res.status !== 200) throw new Error(`0x0.st HTTP ${res.status}`);
  const url = String(res.data || '').trim();
  if (!url.startsWith('https://') && !url.startsWith('http://')) {
    throw new Error(url || '0x0.st gagal');
  }
  return url;
}

async function uploadToTmpfiles(filePath, fileName) {
  const form = new FormData();
  form.append('file', fs.createReadStream(filePath), fileName || 'file');

  const res = await axios.post('https://tmpfiles.org/api/v1/upload', form, {
    headers: {
      ...form.getHeaders(),
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    },
    maxContentLength: Infinity,
    maxBodyLength: Infinity,
    timeout: 120000,
    validateStatus: () => true,
  });

  if (res.status !== 200) throw new Error(`tmpfiles HTTP ${res.status}`);
  const data = res.data;
  if (data?.status !== 'success' || !data?.data?.url) {
    throw new Error(JSON.stringify(data) || 'tmpfiles gagal');
  }
  let url = data.data.url;
  url = url.replace('tmpfiles.org/', 'tmpfiles.org/dl/');
  return url;
}

async function uploadToGofile(filePath, fileName) {
  const serversRes = await axios.get('https://api.gofile.io/servers', { timeout: 15000 });
  const servers = serversRes.data?.data?.servers;
  if (!servers || !servers.length) throw new Error('GoFile no server');
  const server = servers[0].name;

  const form = new FormData();
  form.append('file', fs.createReadStream(filePath), fileName || 'file');

  const res = await axios.post(`https://${server}.gofile.io/contents/uploadfile`, form, {
    headers: {
      ...form.getHeaders(),
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    },
    maxContentLength: Infinity,
    maxBodyLength: Infinity,
    timeout: 120000,
    validateStatus: () => true,
  });

  if (res.status !== 200) throw new Error(`GoFile HTTP ${res.status}`);
  const data = res.data;
  if (data?.status !== 'ok' || !data?.data?.downloadPage) {
    throw new Error(JSON.stringify(data) || 'GoFile gagal');
  }
  return data.data.downloadPage;
}

async function smartUpload(filePath, fileName) {
  const errors = [];

  try {
    const url = await uploadTo0x0(filePath, fileName);
    return { url, service: '0x0.st' };
  } catch (e) {
    errors.push(`0x0.st: ${e.message}`);
  }

  try {
    const url = await uploadToTmpfiles(filePath, fileName);
    return { url, service: 'tmpfiles.org' };
  } catch (e) {
    errors.push(`tmpfiles: ${e.message}`);
  }

  try {
    const url = await uploadToGofile(filePath, fileName);
    return { url, service: 'GoFile' };
  } catch (e) {
    errors.push(`GoFile: ${e.message}`);
  }

  throw new Error('Semua host gagal:\n' + errors.join('\n'));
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
    `nanti otomatis dapat link.\n\n` +
    `📌 <b>LIAT ANJING MENTOK NYA BERAPA: 200 MB</b>`;

  const keyboard = Markup.inlineKeyboard([
    [
      Markup.button.url('📢 CHANEL OWNER', config.CHANNEL_URL),
      Markup.button.url('👑 OWNER BOT', config.OWNER_URL),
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
  ctx.reply('Cukup kirim file ke bot ini, nanti langsung dapat link-nya.');
});

bot.action('check_join', async (ctx) => {
  await ctx.answerCbQuery();
  const joined = await checkJoined(ctx);
  if (joined) {
    await ctx.deleteMessage().catch(() => {});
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
      `nanti otomatis dapat link.\n\n` +
      `📌 <b>LIAT ANJING MENTOK NYA BERAPA: 200 MB</b>`;

    const keyboard = Markup.inlineKeyboard([
      [
        Markup.button.url('📢 CHANEL OWNER', config.CHANNEL_URL),
        Markup.button.url('👑 OWNER BOT', config.OWNER_URL),
      ],
    ]);
    try {
      await ctx.replyWithPhoto(config.START_PHOTO, { caption, parse_mode: 'HTML', ...keyboard });
    } catch (e) {
      await ctx.reply(caption, { parse_mode: 'HTML', ...keyboard });
    }
  } else {
    await ctx.answerCbQuery('Kamu belum join channel!', { show_alert: true });
  }
});

bot.on(['photo', 'video', 'document', 'audio', 'voice', 'animation', 'sticker'], async (ctx) => {
  const joined = await checkJoined(ctx);
  if (!joined) return forceJoinMessage(ctx);

  let statusMsg = null;
  let filePath = null;

  try {
    const info = getFile(ctx.message);
    if (!info) return ctx.reply('❌ Jenis file tidak didukung.');
    if (info.size > config.MAX_FILE_SIZE) return ctx.reply('❌ File terlalu besar.\nMaksimal 200 MB.');

    statusMsg = await ctx.reply('⏳ UPLOAD KE SERVER KEY.......');

    const fileLink = await ctx.telegram.getFileLink(info.id);
    const safeName = (info.name || 'file').replace(/[^\w.\-() ]+/g, '_').slice(0, 80);
    filePath = path.join(TEMP, `\( {Date.now()}_ \){safeName}`);

    const res = await axios({
      url: fileLink.href,
      responseType: 'stream',
      timeout: 90000,
    });

    const writer = fs.createWriteStream(filePath);
    res.data.pipe(writer);
    await new Promise((resolve, reject) => {
      writer.on('finish', resolve);
      writer.on('error', reject);
    });

    const { url, service } = await smartUpload(filePath, safeName);
    try { fs.unlinkSync(filePath); } catch (e) {}
    filePath = null;

    const sizeText = info.size ? `${(info.size / 1024 / 1024).toFixed(2)} MB` : '-';

    await ctx.telegram.editMessageText(
      ctx.chat.id,
      statusMsg.message_id,
      null,
      `✅ <b>Upload Berhasil</b>\n\n` +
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
    const msg = `❌ <b>gagal upload</b>\n<code>${(err.message || 'Unknown error').slice(0, 300)}</code>`;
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
