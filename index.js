require("dotenv").config();

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const {
  Client,
  GatewayIntentBits,
  Events,
  REST,
  Routes,
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle
} = require("discord.js");

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

const ENV = process.env;
const REQUIRED = [
  "DISCORD_TOKEN", "CLIENT_ID", "GUILD_ID",
  "PANEL_CHANNEL_ID", "BCH_CHANNEL_ID",
  "VEHICLE_REQUESTED_CHANNEL_ID"
];
const missing = REQUIRED.filter(k => !ENV[k] || ENV[k].startsWith("PASTE_"));
if (missing.length) {
  console.error("Thiếu cấu hình trong .env:", missing.join(", "));
  process.exit(1);
}

const DATA_DIR = path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "requests.json");
const VEHICLE_FILE = path.join(__dirname, "config", "vehicles.json");
fs.mkdirSync(DATA_DIR, { recursive: true });

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    console.error(`Không đọc được ${file}:`, err.message);
    return fallback;
  }
}
let requests = readJson(DATA_FILE, {});
const vehicleConfig = readJson(VEHICLE_FILE, { units: [] });

function saveRequests() {
  const tmp = DATA_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(requests, null, 2), "utf8");
  fs.renameSync(tmp, DATA_FILE);
}

function getUnit(key) {
  return vehicleConfig.units.find(u => u.key === key);
}
function getVehicle(unitKey, value) {
  const unit = getUnit(unitKey);
  return unit && unit.vehicles.includes(value) ? value : null;
}
function makeId() {
  return crypto.randomBytes(6).toString("hex").toUpperCase();
}
function unix(ms) {
  return Math.floor(ms / 1000);
}
function statusLabel(status) {
  return ({
    pending: "ĐANG CHỜ DUYỆT",
    accepted: "ĐÃ CHẤP NHẬN CẤP PHƯƠNG TIỆN",
    rejected: "KHÔNG CHẤP NHẬN LẤY XE",
    other: "KẾT QUẢ KHÁC"
  })[status] || "KHÔNG XÁC ĐỊNH";
}
function statusColor(status) {
  return ({ pending: 0xD4A017, accepted: 0x239B56, rejected: 0xC0392B, other: 0x5865F2 })[status] || 0x34495E;
}

function buildRequestEmbed(r) {
  const fields = [
    { name: "Mã hồ sơ", value: `\`${r.id}\``, inline: false },
    { name: "Người đăng ký", value: `<@${r.userId}>`, inline: true },
    { name: "Tổ công tác", value: r.unitName, inline: true },
    { name: "Phương tiện", value: r.vehicle, inline: false },
    { name: "Lý do thực hiện nhiệm vụ", value: r.reason, inline: false },
    { name: "Thời gian thực hiện nhiệm vụ", value: r.duration, inline: false },
    { name: "Trạng thái", value: statusLabel(r.status), inline: false },
    { name: "Người duyệt", value: r.approverId ? `<@${r.approverId}>` : "Chưa có người xét duyệt", inline: false }
  ];
  if (r.decisionNote) {
    fields.push({ name: "Nội dung giải trình / kết quả khác", value: r.decisionNote, inline: false });
  }
  if (r.decidedAt) {
    fields.push({ name: "Thời gian xử lý", value: `<t:${unix(r.decidedAt)}:F>`, inline: false });
  }
  fields.push({ name: "Thời điểm gửi hồ sơ", value: `<t:${unix(r.createdAt)}:F>`, inline: false });

  return new EmbedBuilder()
    .setColor(statusColor(r.status))
    .setTitle("HCMCRP | CAND - YÊU CẦU CẤP PHƯƠNG TIỆN")
    .setDescription("CÔNG AN PHƯỜNG BẾN THÀNH")
    .addFields(fields)
    .setFooter({ text: `HCMCRP CAND | Hồ sơ ${r.id} | Lưu trữ hệ thống` });
}

function buildPanel() {
  const embed = new EmbedBuilder()
    .setColor(0x172B4D)
    .setTitle("HCMCRP | CAND")
    .setDescription([
      "HỆ THỐNG ĐĂNG KÝ PHƯƠNG TIỆN",
      "CÔNG AN PHƯỜNG BẾN THÀNH",
      "",
      "Quy trình đăng ký:",
      "1. Chọn tổ công tác.",
      "2. Chọn phương tiện thuộc tổ đã chọn.",
      "3. Điền lý do và thời gian thực hiện nhiệm vụ.",
      "4. Gửi hồ sơ và chờ Ban Chỉ huy xét duyệt.",
      "",
      "Việc gửi yêu cầu không đồng nghĩa với việc đã được cấp phương tiện.",
      "Chỉ sử dụng phương tiện sau khi hồ sơ được chấp thuận."
    ].join("\n"))
    .setFooter({ text: "HCMCRP CAND | VEHICLE MANAGEMENT SYSTEM" });

  const menu = new StringSelectMenuBuilder()
    .setCustomId("vm_unit_select")
    .setPlaceholder("Chọn tổ công tác")
    .addOptions(vehicleConfig.units.map(u => ({
      label: u.name,
      value: u.key,
      description: `Đăng ký phương tiện thuộc ${u.name}`.slice(0, 100)
    })));

  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(menu)] };
}

function buildVehicleMenu(unitKey) {
  const unit = getUnit(unitKey);
  const embed = new EmbedBuilder()
    .setColor(0x172B4D)
    .setTitle("ĐĂNG KÝ PHƯƠNG TIỆN")
    .setDescription(`Tổ công tác: ${unit.name}\nVui lòng chọn phương tiện cần đăng ký.`);
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`vm_vehicle_select:${unitKey}`)
    .setPlaceholder("Chọn phương tiện")
    .addOptions(unit.vehicles.map((v, i) => ({
      label: v.slice(0, 100),
      value: String(i)
    })));
  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(menu)] };
}

function buildRequestModal(unitKey, vehicle) {
  const modal = new ModalBuilder()
    .setCustomId(`vm_request_modal:${unitKey}:${Buffer.from(vehicle).toString("base64url")}`)
    .setTitle("ĐĂNG KÝ PHƯƠNG TIỆN");

  const reason = new TextInputBuilder()
    .setCustomId("reason")
    .setLabel("Lý do thực hiện nhiệm vụ")
    .setStyle(TextInputStyle.Paragraph)
    .setPlaceholder("Trình bày nhiệm vụ và mục đích sử dụng phương tiện")
    .setRequired(true)
    .setMaxLength(1000);

  const duration = new TextInputBuilder()
    .setCustomId("duration")
    .setLabel("Thời gian thực hiện nhiệm vụ")
    .setStyle(TextInputStyle.Short)
    .setPlaceholder("Ví dụ: 14:00 - 16:00 ngày 29/12/2026")
    .setRequired(true)
    .setMaxLength(150);

  modal.addComponents(
    new ActionRowBuilder().addComponents(reason),
    new ActionRowBuilder().addComponents(duration)
  );
  return modal;
}

function buildOtherModal(id) {
  const modal = new ModalBuilder()
    .setCustomId(`vm_other_modal:${id}`)
    .setTitle("GHI NHẬN KẾT QUẢ KHÁC");
  const note = new TextInputBuilder()
    .setCustomId("decision_note")
    .setLabel("Nội dung kết quả / lý do")
    .setStyle(TextInputStyle.Paragraph)
    .setPlaceholder("Ghi rõ kết quả xử lý hoặc lý do khác")
    .setRequired(true)
    .setMaxLength(1000);
  modal.addComponents(new ActionRowBuilder().addComponents(note));
  return modal;
}

function buildDecisionButtons(id, disabled = false) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`vm_decide:accepted:${id}`).setLabel("Chấp nhận").setStyle(ButtonStyle.Success).setDisabled(disabled),
    new ButtonBuilder().setCustomId(`vm_decide:rejected:${id}`).setLabel("Từ chối").setStyle(ButtonStyle.Danger).setDisabled(disabled),
    new ButtonBuilder().setCustomId(`vm_other:${id}`).setLabel("Khác").setStyle(ButtonStyle.Secondary).setDisabled(disabled)
  );
}

async function canApprove(interaction) {
  if (!interaction.inGuild()) return false;
  const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
  if (!member) return false;
  const roleId = ENV.APPROVER_ROLE_ID;
  const hasRole = roleId && !roleId.startsWith("PASTE_") && member.roles.cache.has(roleId);
  const allowAdmins = (ENV.ALLOW_SERVER_ADMINS || "true").toLowerCase() === "true";
  const admin = allowAdmins && (
    member.permissions.has(PermissionFlagsBits.Administrator) ||
    member.permissions.has(PermissionFlagsBits.ManageGuild)
  );
  return Boolean(hasRole || admin);
}

async function sendResult(r) {
  const channel = await client.channels.fetch(ENV.VEHICLE_REQUESTED_CHANNEL_ID).catch(() => null);
  if (!channel || !channel.isTextBased()) {
    console.error("Không tìm thấy kênh vehicle requested.");
    return;
  }
  await channel.send({
    content: `<@${r.userId}> Hồ sơ phương tiện ${r.id} đã có kết quả: ${statusLabel(r.status)}.`,
    embeds: [buildRequestEmbed(r)],
    allowedMentions: { users: [r.userId] }
  });
}

async function registerCommands() {
  const commands = [
    new SlashCommandBuilder()
      .setName("taobangxe")
      .setDescription("Đăng bảng đăng ký phương tiện vào kênh đã cấu hình")
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
      .toJSON(),
    new SlashCommandBuilder()
      .setName("hosoxe")
      .setDescription("Tra cứu hồ sơ phương tiện theo mã")
      .addStringOption(o => o.setName("ma").setDescription("Mã hồ sơ").setRequired(true))
      .toJSON()
  ];
  const rest = new REST({ version: "10" }).setToken(ENV.DISCORD_TOKEN);
  await rest.put(Routes.applicationGuildCommands(ENV.CLIENT_ID, ENV.GUILD_ID), { body: commands });
}

client.once(Events.ClientReady, async () => {
  console.log(`Bot đang hoạt động: ${client.user.tag}`);
  try {
    await registerCommands();
    console.log("Đã đăng ký lệnh Discord.");
  } catch (err) {
    console.error("Không đăng ký được lệnh:", err);
  }
});

client.on(Events.InteractionCreate, async interaction => {
  try {
    if (interaction.isChatInputCommand()) {
      if (interaction.commandName === "taobangxe") {
        const channel = await client.channels.fetch(ENV.PANEL_CHANNEL_ID).catch(() => null);
        if (!channel || !channel.isTextBased()) {
          return interaction.reply({ content: "Không tìm thấy kênh đăng ký đã cấu hình.", ephemeral: true });
        }
        await channel.send(buildPanel());
        return interaction.reply({ content: "Đã đăng bảng đăng ký phương tiện.", ephemeral: true });
      }

      if (interaction.commandName === "hosoxe") {
        const id = interaction.options.getString("ma").toUpperCase();
        const r = requests[id];
        if (!r) return interaction.reply({ content: "Không tìm thấy mã hồ sơ.", ephemeral: true });
        return interaction.reply({ embeds: [buildRequestEmbed(r)], ephemeral: true });
      }
    }

    if (interaction.isStringSelectMenu()) {
      if (interaction.customId === "vm_unit_select") {
        const unit = getUnit(interaction.values[0]);
        if (!unit) return interaction.reply({ content: "Tổ công tác không hợp lệ.", ephemeral: true });
        return interaction.update(buildVehicleMenu(unit.key));
      }

      if (interaction.customId.startsWith("vm_vehicle_select:")) {
        const unitKey = interaction.customId.split(":")[1];
        const unit = getUnit(unitKey);
        const index = Number(interaction.values[0]);
        if (!unit || !Number.isInteger(index) || !unit.vehicles[index]) {
          return interaction.reply({ content: "Phương tiện không hợp lệ.", ephemeral: true });
        }
        return interaction.showModal(buildRequestModal(unitKey, unit.vehicles[index]));
      }
    }

    if (interaction.isModalSubmit()) {
      if (interaction.customId.startsWith("vm_request_modal:")) {
        const parts = interaction.customId.split(":");
        const unitKey = parts[1];
        const vehicle = Buffer.from(parts[2], "base64url").toString("utf8");
        const unit = getUnit(unitKey);
        if (!unit || !getVehicle(unitKey, vehicle)) {
          return interaction.reply({ content: "Thông tin tổ hoặc phương tiện không hợp lệ.", ephemeral: true });
        }

        const id = makeId();
        const r = {
          id,
          guildId: interaction.guildId,
          userId: interaction.user.id,
          unitKey,
          unitName: unit.name,
          vehicle,
          reason: interaction.fields.getTextInputValue("reason").trim(),
          duration: interaction.fields.getTextInputValue("duration").trim(),
          status: "pending",
          approverId: null,
          decisionNote: null,
          createdAt: Date.now(),
          decidedAt: null,
          history: [],
          bchChannelId: ENV.BCH_CHANNEL_ID,
          bchMessageId: null
        };
        requests[id] = r;
        saveRequests();

        const channel = await client.channels.fetch(ENV.BCH_CHANNEL_ID).catch(() => null);
        if (!channel || !channel.isTextBased()) {
          delete requests[id];
          saveRequests();
          return interaction.reply({ content: "Không gửi được hồ sơ đến kênh Ban Chỉ huy. Hãy báo quản trị viên.", ephemeral: true });
        }

        const roleId = ENV.BCH_ROLE_ID;
        const validRole = roleId && !roleId.startsWith("PASTE_");
        const reviewMessage = await channel.send({
          content: validRole ? `<@&${roleId}> Có hồ sơ đăng ký phương tiện mới cần xét duyệt.` : "Có hồ sơ đăng ký phương tiện mới cần xét duyệt.",
          embeds: [buildRequestEmbed(r)],
          components: [buildDecisionButtons(id)],
          allowedMentions: { roles: validRole ? [roleId] : [] }
        });
        r.bchMessageId = reviewMessage.id;
        saveRequests();

        return interaction.reply({
          content: `Đã gửi hồ sơ ${id} đến Ban Chỉ huy. Vui lòng chờ kết quả xét duyệt.`,
          ephemeral: true
        });
      }

      if (interaction.customId.startsWith("vm_other_modal:")) {
        const id = interaction.customId.split(":")[1];
        const r = requests[id];
        if (!r) return interaction.reply({ content: "Không tìm thấy hồ sơ.", ephemeral: true });
        if (r.status !== "pending") return interaction.reply({ content: "Hồ sơ đã được xử lý và khóa.", ephemeral: true });
        if (!(await canApprove(interaction))) return interaction.reply({ content: "Bạn không có quyền xét duyệt.", ephemeral: true });

        const note = interaction.fields.getTextInputValue("decision_note").trim();
        r.status = "other";
        r.approverId = interaction.user.id;
        r.decisionNote = note;
        r.decidedAt = Date.now();
        r.history.push({ status: r.status, approverId: r.approverId, note, at: r.decidedAt });
        saveRequests();

        await interaction.reply({ content: `Đã ghi nhận kết quả khác cho hồ sơ ${id}.`, ephemeral: true });
        const reviewChannel = await client.channels.fetch(r.bchChannelId).catch(() => null);
        const original = reviewChannel && r.bchMessageId
          ? await reviewChannel.messages.fetch(r.bchMessageId).catch(() => null)
          : null;
        if (original) {
          await original.edit({ embeds: [buildRequestEmbed(r)], components: [buildDecisionButtons(id, true)] }).catch(console.error);
        }
        await sendResult(r);
        return;
      }
    }

    if (interaction.isButton()) {
      if (interaction.customId.startsWith("vm_other:")) {
        const id = interaction.customId.split(":")[1];
        const r = requests[id];
        if (!r) return interaction.reply({ content: "Không tìm thấy hồ sơ.", ephemeral: true });
        if (r.status !== "pending") return interaction.reply({ content: "Hồ sơ đã được xử lý và khóa.", ephemeral: true });
        if (!(await canApprove(interaction))) return interaction.reply({ content: "Bạn không có quyền xét duyệt.", ephemeral: true });
        return interaction.showModal(buildOtherModal(id));
      }

      if (interaction.customId.startsWith("vm_decide:")) {
        const [, decision, id] = interaction.customId.split(":");
        if (!["accepted", "rejected"].includes(decision)) return;
        const r = requests[id];
        if (!r) return interaction.reply({ content: "Không tìm thấy hồ sơ trong dữ liệu lưu trữ.", ephemeral: true });
        if (r.status !== "pending") return interaction.reply({ content: "Hồ sơ đã được xử lý và khóa. Không thể thay đổi kết quả.", ephemeral: true });
        if (!(await canApprove(interaction))) return interaction.reply({ content: "Bạn không có quyền xét duyệt hồ sơ.", ephemeral: true });

        // Cập nhật trạng thái ngay và ghi xuống đĩa trước khi cập nhật giao diện.
        r.status = decision;
        r.approverId = interaction.user.id;
        r.decidedAt = Date.now();
        r.history.push({ status: decision, approverId: interaction.user.id, at: r.decidedAt });
        saveRequests();

        await interaction.update({
          embeds: [buildRequestEmbed(r)],
          components: [buildDecisionButtons(id, true)]
        });
        await sendResult(r);
      }
    }
  } catch (err) {
    console.error("Lỗi xử lý tương tác:", err);
    if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
      await interaction.reply({ content: "Có lỗi hệ thống. Vui lòng thử lại hoặc báo quản trị viên.", ephemeral: true }).catch(() => {});
    }
  }
});

client.login(ENV.DISCORD_TOKEN);
