require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");
const {
  Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder,
  EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder, ModalBuilder,
  TextInputBuilder, TextInputStyle, ButtonBuilder, ButtonStyle,
  PermissionFlagsBits
} = require("discord.js");

const REQUIRED = ["DISCORD_TOKEN", "CLIENT_ID", "GUILD_ID", "PANEL_CHANNEL_ID", "BCH_CHANNEL_ID", "APPROVER_ROLE_ID"];
for (const name of REQUIRED) {
  if (!process.env[name]?.trim()) {
    console.error(`[CONFIG] Missing environment variable: ${name}`);
    process.exit(1);
  }
}

const TOKEN = process.env.DISCORD_TOKEN.trim();
const CLIENT_ID = process.env.CLIENT_ID.trim();
const GUILD_ID = process.env.GUILD_ID.trim();
const PANEL_CHANNEL_ID = process.env.PANEL_CHANNEL_ID.trim();
const BCH_CHANNEL_ID = process.env.BCH_CHANNEL_ID.trim();
const APPROVER_ROLE_ID = process.env.APPROVER_ROLE_ID.trim();
const RESULT_CHANNEL_ID = (process.env.VEHICLE_REQUESTED_CHANNEL_ID || "").trim();
const ALLOW_SERVER_ADMINS = (process.env.ALLOW_SERVER_ADMINS || "false").toLowerCase() === "true";
const BOT_NAME = process.env.BOT_NAME || "HCMCRP CAND | QUẢN LÝ PHƯƠNG TIỆN";

const UNITS = [
  { key: "antt", name: "Tổ An ninh trật tự cơ sở", vehicles: ["Xe mô tô Honda Future màu đỏ"] },
  { key: "conganphuong", name: "Cán bộ công tác Công an phường", vehicles: ["Xe ô tô bán tải", "Xe mô tô Honda Future màu trắng"] },
  { key: "cstt", name: "Tổ Cảnh sát trật tự", vehicles: ["Xe mô tô Honda NX500"] }
];

const STATUS = {
  pending: "ĐANG CHỜ BAN CHỈ HUY XEM XÉT",
  accepted: "ĐÃ CHẤP NHẬN CẤP PHƯƠNG TIỆN",
  rejected: "KHÔNG CHẤP NHẬN LẤY XE",
  other: "KẾT QUẢ KHÁC"
};
const COLORS = { pending: 0xD6A23A, accepted: 0x23865A, rejected: 0xB94343, other: 0x64748B };

const DATA_DIR = path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "requests.json");
fs.mkdirSync(DATA_DIR, { recursive: true });

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

function loadRequests() {
  try {
    const value = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    return Array.isArray(value) ? value : [];
  } catch (error) {
    if (error.code !== "ENOENT") console.error("[DATA] Read error:", error);
    return [];
  }
}
let requests = loadRequests();

function saveRequests() {
  const temp = `${DATA_FILE}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(requests, null, 2), "utf8");
  fs.renameSync(temp, DATA_FILE);
}
function makeId() {
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,"0")}${String(d.getDate()).padStart(2,"0")}${String(d.getHours()).padStart(2,"0")}${String(d.getMinutes()).padStart(2,"0")}${String(d.getSeconds()).padStart(2,"0")}`;
  return `PT-${stamp}-${Math.random().toString(36).slice(2,6).toUpperCase()}`;
}
function text(value, max = 1000) {
  const s = String(value ?? "").trim();
  return s ? (s.length > max ? `${s.slice(0, max - 1)}…` : s) : "Không cung cấp";
}
function getUnit(key) { return UNITS.find(x => x.key === key); }
function getRequest(id) { return requests.find(x => x.id === id); }

function canApprove(interaction) {
  if (!interaction.inGuild()) return false;
  const memberRoles = interaction.member?.roles;
  const hasRole = Array.isArray(memberRoles)
    ? memberRoles.includes(APPROVER_ROLE_ID)
    : Boolean(memberRoles?.cache?.has(APPROVER_ROLE_ID));
  const hasAdmin = ALLOW_SERVER_ADMINS && Boolean(
    interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) ||
    interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)
  );
  return hasRole || hasAdmin;
}

function panelEmbed() {
  return new EmbedBuilder()
    .setColor(0x142B45)
    .setTitle("HỆ THỐNG ĐĂNG KÝ PHƯƠNG TIỆN")
    .setDescription([
      "CỔNG TIẾP NHẬN ĐỀ NGHỊ SỬ DỤNG PHƯƠNG TIỆN",
      "",
      "Thành viên chọn đúng đơn vị công tác và phương tiện được bố trí, sau đó khai báo lý do cùng thời gian thực hiện nhiệm vụ.",
      "",
      "**QUY TRÌNH THỰC HIỆN**",
      "01. Chọn đơn vị công tác.",
      "02. Chọn phương tiện thuộc đơn vị.",
      "03. Điền lý do và thời gian đề nghị.",
      "04. Chờ Ban Chỉ huy xem xét, quyết định.",
      "",
      "**LƯU Ý:** Không tự ý sử dụng phương tiện khi chưa có kết quả chấp thuận."
    ].join("\n"))
    .setFooter({ text: BOT_NAME });
}
function panelRows() {
  const menu = new StringSelectMenuBuilder()
    .setCustomId("vehicle:unit")
    .setPlaceholder("Chọn đơn vị công tác")
    .addOptions(UNITS.map(u => ({
      label: u.name, value: u.key,
      description: `Xem phương tiện thuộc ${u.name}`.slice(0, 100)
    })));
  return [new ActionRowBuilder().addComponents(menu)];
}

function requestEmbed(r) {
  const e = new EmbedBuilder()
    .setColor(COLORS[r.status] ?? 0x142B45)
    .setTitle(`PHIẾU ĐỀ NGHỊ SỬ DỤNG PHƯƠNG TIỆN | ${r.id}`)
    .setDescription("HỒ SƠ TIẾP NHẬN VÀ XỬ LÝ CỦA BAN CHỈ HUY")
    .addFields(
      { name: "Người đề nghị", value: `<@${r.userId}>`, inline: true },
      { name: "Đơn vị công tác", value: text(r.unit, 200), inline: true },
      { name: "Phương tiện đề nghị", value: text(r.vehicle, 200), inline: false },
      { name: "Lý do thực hiện nhiệm vụ", value: text(r.reason, 1000), inline: false },
      { name: "Thời gian đề nghị sử dụng", value: text(r.duration, 200), inline: false },
      { name: "Tình trạng hồ sơ", value: STATUS[r.status] || "KHÔNG XÁC ĐỊNH", inline: false },
      { name: "Cán bộ xử lý", value: r.approverName ? `${r.approverName} (<@${r.approverId}>)` : "Chưa xử lý", inline: false }
    )
    .setTimestamp(new Date(r.createdAt))
    .setFooter({ text: BOT_NAME });

  if (r.decisionNote) e.addFields({ name: "Ghi chú kết quả", value: text(r.decisionNote, 1000) });
  if (r.decidedAt) e.addFields({ name: "Thời điểm xử lý", value: `<t:${Math.floor(new Date(r.decidedAt).getTime()/1000)}:F>` });
  return e;
}
function decisionRows(r) {
  const locked = r.status !== "pending";
  return [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`vehicle:decision:accepted:${r.id}`).setLabel("CHẤP NHẬN").setStyle(ButtonStyle.Success).setDisabled(locked),
    new ButtonBuilder().setCustomId(`vehicle:decision:rejected:${r.id}`).setLabel("TỪ CHỐI").setStyle(ButtonStyle.Danger).setDisabled(locked),
    new ButtonBuilder().setCustomId(`vehicle:decision:other:${r.id}`).setLabel("KẾT QUẢ KHÁC").setStyle(ButtonStyle.Secondary).setDisabled(locked)
  )];
}

async function sendResult(r) {
  const e = new EmbedBuilder()
    .setColor(COLORS[r.status] ?? 0x64748B)
    .setTitle(`KẾT QUẢ XỬ LÝ HỒ SƠ ${r.id}`)
    .setDescription([
      `Người đăng ký: <@${r.userId}>`,
      `Đơn vị: **${r.unit}**`,
      `Phương tiện: **${r.vehicle}**`,
      `Kết quả: **${STATUS[r.status]}**`,
      `Người xử lý: **${r.approverName || "Không xác định"}**`,
      r.decisionNote ? `Ghi chú: ${text(r.decisionNote, 700)}` : ""
    ].filter(Boolean).join("\n"))
    .setTimestamp(new Date(r.decidedAt))
    .setFooter({ text: BOT_NAME });

  if (RESULT_CHANNEL_ID) {
    try {
      const ch = await client.channels.fetch(RESULT_CHANNEL_ID);
      if (ch?.isTextBased()) {
        await ch.send({ content: `<@${r.userId}>`, embeds: [e], allowedMentions: { users: [r.userId] } });
        return;
      }
    } catch (err) { console.error("[NOTICE] Result channel error:", err.message); }
  }
  try {
    const user = await client.users.fetch(r.userId);
    await user.send({ embeds: [e] });
  } catch (err) { console.warn("[NOTICE] Cannot DM requester:", err.message); }
}

async function registerCommands() {
  const commands = [
    new SlashCommandBuilder()
      .setName("taobangxe")
      .setDescription("Đăng bảng đăng ký phương tiện tại kênh đã cấu hình.")
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
    new SlashCommandBuilder()
      .setName("hosoxe")
      .setDescription("Tra cứu hồ sơ đăng ký phương tiện.")
      .addStringOption(o => o.setName("ma").setDescription("Mã hồ sơ cần tra cứu").setRequired(true)),
    new SlashCommandBuilder()
      .setName("thongke")
      .setDescription("Xem thống kê hồ sơ phương tiện.")
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  ].map(x => x.toJSON());

  const rest = new REST({ version: "10" }).setToken(TOKEN);
  await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands });
}
async function reply(interaction, payload) {
  try {
    if (interaction.deferred || interaction.replied) await interaction.followUp(payload);
    else await interaction.reply(payload);
  } catch (err) { console.error("[REPLY]", err.message); }
}

client.once("ready", async () => {
  console.log(`[READY] Bot logged in: ${client.user.tag}`);
  console.log(`[DATA] Loaded ${requests.length} records.`);
  try {
    await registerCommands();
    console.log("[COMMANDS] Slash commands registered.");
  } catch (err) { console.error("[COMMANDS] Registration error:", err); }
});

client.on("interactionCreate", async interaction => {
  try {
    if (interaction.isChatInputCommand()) {
      if (interaction.commandName === "taobangxe") {
        if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild))
          return reply(interaction, { content: "Bạn không có quyền tạo bảng đăng ký.", ephemeral: true });
        const channel = await client.channels.fetch(PANEL_CHANNEL_ID);
        if (!channel?.isTextBased())
          return reply(interaction, { content: "Kênh đăng ký chưa được cấu hình đúng.", ephemeral: true });
        await channel.send({ embeds: [panelEmbed()], components: panelRows() });
        return reply(interaction, {
          content: `Đã đăng bảng công khai tại <#${PANEL_CHANNEL_ID}>. Thành viên trong kênh đều có thể sử dụng cùng bảng này.`,
          ephemeral: true
        });
      }

      if (interaction.commandName === "hosoxe") {
        const id = interaction.options.getString("ma", true).trim().toUpperCase();
        const r = getRequest(id);
        if (!r) return reply(interaction, { content: "Không tìm thấy hồ sơ có mã này.", ephemeral: true });
        const owner = r.userId === interaction.user.id;
        const manager = canApprove(interaction) || interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild);
        if (!owner && !manager)
          return reply(interaction, { content: "Bạn không có quyền xem hồ sơ này.", ephemeral: true });
        return reply(interaction, { embeds: [requestEmbed(r)], ephemeral: true });
      }

      if (interaction.commandName === "thongke") {
        const count = s => requests.filter(r => r.status === s).length;
        const e = new EmbedBuilder().setColor(0x142B45).setTitle("THỐNG KÊ HỒ SƠ PHƯƠNG TIỆN")
          .addFields(
            { name: "Tổng hồ sơ", value: String(requests.length), inline: true },
            { name: "Đang chờ", value: String(count("pending")), inline: true },
            { name: "Đã chấp nhận", value: String(count("accepted")), inline: true },
            { name: "Từ chối", value: String(count("rejected")), inline: true },
            { name: "Kết quả khác", value: String(count("other")), inline: true }
          ).setTimestamp().setFooter({ text: BOT_NAME });
        return reply(interaction, { embeds: [e], ephemeral: true });
      }
    }

    // Public panel stays visible to everyone. Each selection response is private to its user.
    if (interaction.isStringSelectMenu() && interaction.customId === "vehicle:unit") {
      const unit = getUnit(interaction.values[0]);
      if (!unit) return reply(interaction, { content: "Đơn vị lựa chọn không hợp lệ.", ephemeral: true });
      const menu = new StringSelectMenuBuilder()
        .setCustomId(`vehicle:type:${unit.key}`)
        .setPlaceholder("Chọn phương tiện được bố trí")
        .addOptions(unit.vehicles.map((v, i) => ({ label: v, value: String(i) })));
      return reply(interaction, {
        content: `Đơn vị đã chọn: **${unit.name}**\nVui lòng chọn phương tiện:`,
        components: [new ActionRowBuilder().addComponents(menu)],
        ephemeral: true
      });
    }

    if (interaction.isStringSelectMenu() && interaction.customId.startsWith("vehicle:type:")) {
      const unit = getUnit(interaction.customId.split(":")[2]);
      const vehicle = unit?.vehicles[Number(interaction.values[0])];
      if (!unit || !vehicle)
        return reply(interaction, { content: "Không xác định được phương tiện.", ephemeral: true });

      const modal = new ModalBuilder()
        .setCustomId(`vehicle:form:${unit.key}:${unit.vehicles.indexOf(vehicle)}`)
        .setTitle("Thông tin đề nghị sử dụng xe");
      const reason = new TextInputBuilder().setCustomId("reason")
        .setLabel("Lý do thực hiện nhiệm vụ").setStyle(TextInputStyle.Paragraph)
        .setPlaceholder("Trình bày rõ nội dung và mục đích sử dụng phương tiện.")
        .setMinLength(5).setMaxLength(1000).setRequired(true);
      const duration = new TextInputBuilder().setCustomId("duration")
        .setLabel("Thời gian đề nghị sử dụng").setStyle(TextInputStyle.Short)
        .setPlaceholder("Ví dụ: 08:00–11:00 ngày 30/12/2026")
        .setMaxLength(200).setRequired(true);
      modal.addComponents(new ActionRowBuilder().addComponents(reason), new ActionRowBuilder().addComponents(duration));
      return interaction.showModal(modal);
    }

    if (interaction.isModalSubmit() && interaction.customId.startsWith("vehicle:form:")) {
      const [, , unitKey, indexText] = interaction.customId.split(":");
      const unit = getUnit(unitKey);
      const vehicle = unit?.vehicles[Number(indexText)];
      if (!unit || !vehicle)
        return reply(interaction, { content: "Đơn vị hoặc phương tiện không hợp lệ.", ephemeral: true });

      const r = {
        id: makeId(), guildId: interaction.guildId,
        userId: interaction.user.id, username: interaction.user.tag,
        unit: unit.name, vehicle,
        reason: interaction.fields.getTextInputValue("reason").trim(),
        duration: interaction.fields.getTextInputValue("duration").trim(),
        status: "pending", createdAt: new Date().toISOString(),
        approverId: null, approverName: null, decidedAt: null, decisionNote: null,
        bchMessageId: null, bchChannelId: BCH_CHANNEL_ID
      };

      const bch = await client.channels.fetch(BCH_CHANNEL_ID);
      if (!bch?.isTextBased())
        return reply(interaction, { content: "Kênh Ban Chỉ huy chưa được cấu hình đúng.", ephemeral: true });

      const message = await bch.send({
        content: `<@&${APPROVER_ROLE_ID}> Có hồ sơ đề nghị sử dụng phương tiện mới cần xem xét.`,
        embeds: [requestEmbed(r)],
        components: decisionRows(r),
        allowedMentions: { roles: [APPROVER_ROLE_ID] }
      });
      r.bchMessageId = message.id;
      requests.push(r);
      saveRequests();

      return reply(interaction, {
        content: `Hồ sơ đã gửi Ban Chỉ huy.\n**Mã hồ sơ:** ${r.id}\n**Đơn vị:** ${r.unit}\n**Phương tiện:** ${r.vehicle}\nTra cứu bằng \`/hosoxe ma:${r.id}\`.`,
        ephemeral: true
      });
    }

    if (interaction.isButton() && interaction.customId.startsWith("vehicle:decision:")) {
      const [, , decision, id] = interaction.customId.split(":");
      const r = getRequest(id);
      if (!r) return reply(interaction, { content: "Không tìm thấy hồ sơ.", ephemeral: true });
      if (!canApprove(interaction))
        return reply(interaction, { content: "Bạn không có quyền xử lý hồ sơ. Chỉ role BCH được cấu hình mới có quyền duyệt.", ephemeral: true });
      if (r.status !== "pending")
        return reply(interaction, { content: "Hồ sơ đã được xử lý trước đó.", ephemeral: true });
      if (!["accepted", "rejected", "other"].includes(decision))
        return reply(interaction, { content: "Kết quả không hợp lệ.", ephemeral: true });

      if (decision === "other") {
        const modal = new ModalBuilder().setCustomId(`vehicle:note:${r.id}`).setTitle("Ghi nhận kết quả khác");
        const note = new TextInputBuilder().setCustomId("note")
          .setLabel("Nội dung kết quả / ghi chú").setStyle(TextInputStyle.Paragraph)
          .setPlaceholder("Ghi rõ hướng xử lý khác hoặc lý do chưa quyết định.")
          .setMaxLength(1000).setRequired(true);
        modal.addComponents(new ActionRowBuilder().addComponents(note));
        return interaction.showModal(modal);
      }
      return finalizeDecision(interaction, r, decision, "");
    }

    if (interaction.isModalSubmit() && interaction.customId.startsWith("vehicle:note:")) {
      const id = interaction.customId.split(":")[2];
      const r = getRequest(id);
      if (!r) return reply(interaction, { content: "Không tìm thấy hồ sơ.", ephemeral: true });
      if (!canApprove(interaction))
        return reply(interaction, { content: "Bạn không có quyền xử lý hồ sơ.", ephemeral: true });
      if (r.status !== "pending")
        return reply(interaction, { content: "Hồ sơ đã được xử lý trước đó.", ephemeral: true });
      const note = interaction.fields.getTextInputValue("note").trim();
      return finalizeDecision(interaction, r, "other", note);
    }
  } catch (error) {
    console.error("[INTERACTION ERROR]", error);
    await reply(interaction, {
      content: "Đã xảy ra lỗi khi xử lý thao tác. Vui lòng báo quản trị viên.",
      ephemeral: true
    });
  }
});

async function finalizeDecision(interaction, r, decision, note) {
  if (r.status !== "pending")
    return reply(interaction, { content: "Hồ sơ đã được xử lý trước đó.", ephemeral: true });

  r.status = decision;
  r.approverId = interaction.user.id;
  r.approverName = interaction.member?.displayName || interaction.user.globalName || interaction.user.username;
  r.decidedAt = new Date().toISOString();
  r.decisionNote = note || null;
  saveRequests();

  try {
    await interaction.update({ embeds: [requestEmbed(r)], components: decisionRows(r) });
  } catch (error) {
    console.error("[DECISION] Could not update BCH message:", error);
    await reply(interaction, {
      content: "Đã lưu kết quả nhưng không cập nhật được tin nhắn BCH. Kiểm tra quyền bot trong kênh.",
      ephemeral: true
    });
  }

  await sendResult(r);
  console.log(`[DECISION] ${r.id}: ${STATUS[decision]} | ${r.approverName}`);
}

client.on("error", error => console.error("[CLIENT ERROR]", error));
process.on("unhandledRejection", error => console.error("[UNHANDLED]", error));
process.on("uncaughtException", error => console.error("[FATAL]", error));

client.login(TOKEN);
