require("dotenv").config();

const fs = require("fs");
const path = require("path");
const {
  Client, GatewayIntentBits, Partials, REST, Routes,
  SlashCommandBuilder, EmbedBuilder, ActionRowBuilder,
  StringSelectMenuBuilder, ModalBuilder, TextInputBuilder,
  TextInputStyle, ButtonBuilder, ButtonStyle, PermissionFlagsBits
} = require("discord.js");

const REQUIRED = ["DISCORD_TOKEN", "CLIENT_ID", "GUILD_ID", "PANEL_CHANNEL_ID", "BCH_CHANNEL_ID", "APPROVER_ROLE_ID"];
for (const key of REQUIRED) {
  if (!process.env[key] || process.env[key].includes("YOUR_")) {
    console.error(`❌ Thiếu hoặc chưa cấu hình ${key} trong file .env`);
    process.exit(1);
  }
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds],
  partials: [Partials.Channel]
});

const DATA_DIR = path.join(__dirname, "data");
const REQUESTS_FILE = path.join(DATA_DIR, "requests.json");
const CONFIG_FILE = path.join(__dirname, "config", "vehicles.json");
fs.mkdirSync(DATA_DIR, { recursive: true });

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); }
  catch { return fallback; }
}
function writeJson(file, value) {
  const temp = file + ".tmp";
  fs.writeFileSync(temp, JSON.stringify(value, null, 2), "utf8");
  fs.renameSync(temp, file);
}
let requests = readJson(REQUESTS_FILE, []);
const settings = readJson(CONFIG_FILE, {
  teams: ["Tổ 1", "Tổ 2", "Tổ 3", "Tổ 4"],
  vehicles: [
    "Xe máy tuần tra", "Xe máy công tác", "Ô tô tuần tra",
    "Ô tô chỉ huy", "Ô tô chuyên dụng", "Xe bán tải",
    "Xe cứu thương", "Phương tiện khác"
  ]
});

const allowAdmins = (process.env.ALLOW_SERVER_ADMINS || "false").toLowerCase() === "true";
const vehicleChannelId = process.env.VEHICLE_REQUESTED_CHANNEL_ID || "";
const brand = process.env.BOT_NAME || "HCMCRP CAND | HỆ THỐNG DUYỆT XE";

function saveRequests() { writeJson(REQUESTS_FILE, requests); }
function makeId() {
  const n = String(Date.now()).slice(-8);
  const suffix = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `XE-${n}-${suffix}`;
}
function clip(s, max = 1000) {
  return String(s || "").slice(0, max);
}
function isApprover(interaction) {
  if (!interaction.inGuild()) return false;
  const member = interaction.member;
  const roleOk = member?.roles?.cache?.has(process.env.APPROVER_ROLE_ID);
  const adminOk = allowAdmins && member?.permissions?.has(PermissionFlagsBits.Administrator);
  return Boolean(roleOk || adminOk);
}
function panelEmbed() {
  return new EmbedBuilder()
    .setColor(0x142b45)
    .setTitle("HỆ THỐNG ĐĂNG KÝ PHƯƠNG TIỆN")
    .setDescription([
      "Vui lòng sử dụng bảng bên dưới để đăng ký phương tiện phục vụ công tác.",
      "",
      "1. Chọn tổ công tác.",
      "2. Chọn phương tiện cần đăng ký.",
      "3. Điền lý do và thời gian thực hiện nhiệm vụ.",
      "4. Hồ sơ sẽ được chuyển đến Ban Chỉ huy để xem xét.",
      "",
      "⚠️ Chỉ sử dụng phương tiện sau khi hồ sơ được chấp thuận."
    ].join("\n"))
    .setFooter({ text: brand });
}
function panelRows() {
  const options = settings.teams.slice(0, 25).map((team, i) => ({
    label: clip(team, 100), value: `team_${i}`, description: `Đăng ký phương tiện cho ${team}`.slice(0, 100)
  }));
  const menu = new StringSelectMenuBuilder()
    .setCustomId("vehicle_team")
    .setPlaceholder("Chọn tổ công tác")
    .addOptions(options);
  return [new ActionRowBuilder().addComponents(menu)];
}
function requestEmbed(r) {
  const statusMap = {
    pending: "ĐANG CHỜ XEM XÉT",
    approved: "ĐÃ CHẤP NHẬN",
    rejected: "ĐÃ TỪ CHỐI",
    other: "CHƯA ĐƯỢC CHẤP THUẬN / KHÁC"
  };
  const colors = { pending: 0xf1c40f, approved: 0x2ecc71, rejected: 0xe74c3c, other: 0x95a5a6 };
  const e = new EmbedBuilder()
    .setColor(colors[r.status] || 0x5865f2)
    .setTitle(`HỒ SƠ ĐĂNG KÝ PHƯƠNG TIỆN — ${r.id}`)
    .addFields(
      { name: "Người đăng ký", value: `<@${r.userId}>`, inline: true },
      { name: "Tổ công tác", value: r.team, inline: true },
      { name: "Phương tiện", value: r.vehicle, inline: true },
      { name: "Lý do thực hiện nhiệm vụ", value: clip(r.reason), inline: false },
      { name: "Thời gian thực hiện nhiệm vụ", value: clip(r.duration), inline: false },
      { name: "Trạng thái", value: statusMap[r.status] || r.status, inline: true },
      { name: "Người xử lý", value: r.approverId ? `<@${r.approverId}>` : "Chưa có", inline: true }
    )
    .setTimestamp(new Date(r.createdAt))
    .setFooter({ text: brand });
  if (r.decisionNote) e.addFields({ name: "Ghi chú xử lý", value: clip(r.decisionNote) });
  if (r.decidedAt) e.addFields({ name: "Thời điểm xử lý", value: `<t:${Math.floor(new Date(r.decidedAt).getTime()/1000)}:F>` });
  return e;
}
function decisionRows(r) {
  const disabled = r.status !== "pending";
  return [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`decision_approved_${r.id}`).setLabel("Chấp nhận").setStyle(ButtonStyle.Success).setDisabled(disabled),
    new ButtonBuilder().setCustomId(`decision_rejected_${r.id}`).setLabel("Từ chối").setStyle(ButtonStyle.Danger).setDisabled(disabled),
    new ButtonBuilder().setCustomId(`decision_other_${r.id}`).setLabel("Khác / Chưa duyệt").setStyle(ButtonStyle.Secondary).setDisabled(disabled)
  )];
}
async function notifyRequester(r, statusText) {
  const msg = `Hồ sơ **${r.id}** của bạn đã được xử lý.\nKết quả: **${statusText}**.\nNgười xử lý: ${r.approverId ? `<@${r.approverId}>` : "Không xác định"}.`;
  try {
    const user = await client.users.fetch(r.userId);
    await user.send(msg);
  } catch {
    if (vehicleChannelId) {
      try {
        const ch = await client.channels.fetch(vehicleChannelId);
        if (ch?.isTextBased()) await ch.send(`<@${r.userId}> ${msg}`);
      } catch (e) { console.error("Không gửi được thông báo:", e.message); }
    }
  }
}
async function registerCommands() {
  const commands = [
    new SlashCommandBuilder()
      .setName("taobangxe")
      .setDescription("Tạo bảng đăng ký phương tiện tại kênh đã cấu hình.")
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
    new SlashCommandBuilder()
      .setName("hosoxe")
      .setDescription("Tra cứu hồ sơ đăng ký phương tiện.")
      .addStringOption(o => o.setName("ma").setDescription("Mã hồ sơ, ví dụ XE-12345678-ABC").setRequired(true))
  ].map(c => c.toJSON());
  const rest = new REST({ version: "10" }).setToken(process.env.DISCORD_TOKEN);
  await rest.put(Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID), { body: commands });
  console.log("✅ Đã đăng ký slash commands cho máy chủ.");
}

client.once("ready", async () => {
  console.log(`✅ Bot đã đăng nhập: ${client.user.tag}`);
  try { await registerCommands(); }
  catch (e) { console.error("❌ Không đăng ký được lệnh:", e); }
});

client.on("interactionCreate", async interaction => {
  try {
    if (interaction.isChatInputCommand()) {
      if (interaction.commandName === "taobangxe") {
        if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
          return interaction.reply({ content: "Bạn không có quyền tạo bảng đăng ký.", ephemeral: true });
        }
        const channel = await client.channels.fetch(process.env.PANEL_CHANNEL_ID);
        if (!channel?.isTextBased()) return interaction.reply({ content: "Kênh bảng đăng ký không hợp lệ.", ephemeral: true });
        await channel.send({ embeds: [panelEmbed()], components: panelRows() });
        return interaction.reply({ content: `Đã tạo bảng đăng ký tại <#${channel.id}>.`, ephemeral: true });
      }
      if (interaction.commandName === "hosoxe") {
        const id = interaction.options.getString("ma", true).trim().toUpperCase();
        const r = requests.find(x => x.id.toUpperCase() === id);
        if (!r) return interaction.reply({ content: "Không tìm thấy hồ sơ có mã này.", ephemeral: true });
        const canSee = r.userId === interaction.user.id || isApprover(interaction) ||
          interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild);
        if (!canSee) return interaction.reply({ content: "Bạn không có quyền xem hồ sơ này.", ephemeral: true });
        return interaction.reply({ embeds: [requestEmbed(r)], ephemeral: true });
      }
    }

    if (interaction.isStringSelectMenu() && interaction.customId === "vehicle_team") {
      const idx = Number(interaction.values[0].replace("team_", ""));
      const team = settings.teams[idx];
      if (!team) return interaction.reply({ content: "Tổ công tác không hợp lệ.", ephemeral: true });
      const vehicleMenu = new StringSelectMenuBuilder()
        .setCustomId(`vehicle_type_${idx}`)
        .setPlaceholder("Chọn phương tiện")
        .addOptions(settings.vehicles.slice(0, 25).map((v, i) => ({ label: clip(v, 100), value: `vehicle_${i}` })));
      return interaction.reply({
        content: `Đã chọn **${team}**. Tiếp tục chọn phương tiện:`,
        components: [new ActionRowBuilder().addComponents(vehicleMenu)],
        ephemeral: true
      });
    }

    if (interaction.isStringSelectMenu() && interaction.customId.startsWith("vehicle_type_")) {
      const teamIdx = Number(interaction.customId.split("_").pop());
      const vehicleIdx = Number(interaction.values[0].replace("vehicle_", ""));
      const team = settings.teams[teamIdx], vehicle = settings.vehicles[vehicleIdx];
      if (!team || !vehicle) return interaction.reply({ content: "Thông tin lựa chọn không hợp lệ.", ephemeral: true });
      const modal = new ModalBuilder()
        .setCustomId(`vehicle_form_${teamIdx}_${vehicleIdx}`)
        .setTitle("Thông tin đăng ký phương tiện");
      const reason = new TextInputBuilder().setCustomId("reason").setLabel("Lý do thực hiện nhiệm vụ")
        .setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1000)
        .setPlaceholder("Nêu rõ nhiệm vụ cần sử dụng phương tiện...");
      const duration = new TextInputBuilder().setCustomId("duration").setLabel("Thời gian thực hiện nhiệm vụ")
        .setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(200)
        .setPlaceholder("Ví dụ: 08:00–11:00, ngày 30/12/2026");
      modal.addComponents(
        new ActionRowBuilder().addComponents(reason),
        new ActionRowBuilder().addComponents(duration)
      );
      return interaction.showModal(modal);
    }

    if (interaction.isModalSubmit() && interaction.customId.startsWith("vehicle_form_")) {
      const [, , teamIdx, vehicleIdx] = interaction.customId.split("_");
      const team = settings.teams[Number(teamIdx)], vehicle = settings.vehicles[Number(vehicleIdx)];
      const reason = interaction.fields.getTextInputValue("reason").trim();
      const duration = interaction.fields.getTextInputValue("duration").trim();
      if (!team || !vehicle) return interaction.reply({ content: "Không xác định được tổ hoặc phương tiện.", ephemeral: true });
      const id = makeId();
      const r = {
        id, userId: interaction.user.id, username: interaction.user.tag,
        team, vehicle, reason, duration, status: "pending",
        createdAt: new Date().toISOString(), approverId: null,
        decidedAt: null, decisionNote: null, messageId: null, channelId: null
      };
      const bch = await client.channels.fetch(process.env.BCH_CHANNEL_ID);
      if (!bch?.isTextBased()) return interaction.reply({ content: "Kênh BCH không hợp lệ. Vui lòng báo quản trị viên.", ephemeral: true });
      const msg = await bch.send({
        content: `<@&${process.env.APPROVER_ROLE_ID}> Có hồ sơ phương tiện mới cần xem xét.`,
        embeds: [requestEmbed(r)], components: decisionRows(r),
        allowedMentions: { roles: [process.env.APPROVER_ROLE_ID] }
      });
      r.messageId = msg.id; r.channelId = msg.channel.id;
      requests.push(r); saveRequests();
      return interaction.reply({
        content: `Đã gửi hồ sơ thành công.\nMã hồ sơ: **${id}**\nTổ: **${team}**\nPhương tiện: **${vehicle}**\nBạn có thể dùng \`/hosoxe ma:${id}\` để tra cứu.`,
        ephemeral: true
      });
    }

    if (interaction.isButton() && interaction.customId.startsWith("decision_")) {
      const parts = interaction.customId.split("_");
      const status = parts[1], id = parts.slice(2).join("_");
      const r = requests.find(x => x.id === id);
      if (!r) return interaction.reply({ content: "Không tìm thấy hồ sơ trong dữ liệu.", ephemeral: true });
      if (!isApprover(interaction)) return interaction.reply({ content: "Bạn không có quyền xử lý hồ sơ này.", ephemeral: true });
      if (r.status !== "pending") return interaction.reply({ content: "Hồ sơ này đã được xử lý trước đó.", ephemeral: true });
      const labels = { approved: "Chấp nhận", rejected: "Từ chối", other: "Khác / Chưa duyệt" };
      r.status = status; r.approverId = interaction.user.id; r.decidedAt = new Date().toISOString();
      saveRequests();
      await interaction.update({ embeds: [requestEmbed(r)], components: decisionRows(r) });
      await notifyRequester(r, labels[status]);
      return;
    }
  } catch (error) {
    console.error("Lỗi interaction:", error);
    const message = "Đã xảy ra lỗi khi xử lý thao tác. Vui lòng thử lại hoặc báo quản trị viên.";
    if (interaction.deferred || interaction.replied) {
      try { await interaction.followUp({ content: message, ephemeral: true }); } catch {}
    } else {
      try { await interaction.reply({ content: message, ephemeral: true }); } catch {}
    }
  }
});

process.on("unhandledRejection", e => console.error("Unhandled rejection:", e));
client.login(process.env.DISCORD_TOKEN);
