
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

// ==========================================
// 1. KHỞI TẠO BOT
// ==========================================

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

const ENV = process.env;

const REQUIRED = [
  "DISCORD_TOKEN",
  "CLIENT_ID",
  "GUILD_ID",
  "PANEL_CHANNEL_ID",
  "BCH_CHANNEL_ID",
  "VEHICLE_REQUESTED_CHANNEL_ID"
];

const missing = REQUIRED.filter(
  key => !ENV[key] || ENV[key].startsWith("PASTE_")
);

if (missing.length) {
  console.error("THIẾU CẤU HÌNH:", missing.join(", "));
  process.exit(1);
}

// ==========================================
// 2. DANH SÁCH TỔ VÀ PHƯƠNG TIỆN
// ==========================================

const VEHICLE_UNITS = [
  {
    key: "antt",
    name: "Tổ An ninh trật tự cơ sở",
    vehicles: [
      "Xe mô tô Honda Future màu đỏ"
    ]
  },
  {
    key: "conganphuong",
    name: "Tổ Cán bộ công tác Công an phường",
    vehicles: [
      "Xe ô tô bán tải",
      "Xe mô tô Honda Future màu trắng"
    ]
  },
  {
    key: "canhsattrattu",
    name: "Tổ Cảnh sát trật tự",
    vehicles: [
      "Xe mô tô Honda NX500"
    ]
  }
];

function getUnit(key) {
  return VEHICLE_UNITS.find(unit => unit.key === key);
}

function getVehicle(unitKey, vehicle) {
  const unit = getUnit(unitKey);
  return unit && unit.vehicles.includes(vehicle)
    ? vehicle
    : null;
}

// ==========================================
// 3. LƯU TRỮ HỒ SƠ
// ==========================================

const DATA_DIR = path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "requests.json");

fs.mkdirSync(DATA_DIR, { recursive: true });

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    console.log("Chưa có dữ liệu cũ, khởi tạo dữ liệu mới.");
    return fallback;
  }
}

let requests = readJson(DATA_FILE, {});

function saveRequests() {
  const tempFile = DATA_FILE + ".tmp";

  fs.writeFileSync(
    tempFile,
    JSON.stringify(requests, null, 2),
    "utf8"
  );

  fs.renameSync(tempFile, DATA_FILE);
}

// Chống nhiều người xử lý cùng một hồ sơ.
const processingRequests = new Set();

function makeId() {
  return crypto.randomBytes(6).toString("hex").toUpperCase();
}

function unix(ms) {
  return Math.floor(ms / 1000);
}

// ==========================================
// 4. TRẠNG THÁI HỒ SƠ
// ==========================================

function statusLabel(status) {
  const labels = {
    pending: "ĐANG CHỜ XÉT DUYỆT",
    accepted: "ĐÃ CHẤP NHẬN",
    rejected: "ĐÃ TỪ CHỐI",
    other: "ĐÃ GHI NHẬN KẾT QUẢ KHÁC"
  };

  return labels[status] || "KHÔNG XÁC ĐỊNH";
}

function statusColor(status) {
  const colors = {
    pending: 0xD4A017,
    accepted: 0x239B56,
    rejected: 0xC0392B,
    other: 0x5865F2
  };

  return colors[status] || 0x34495E;
}

// ==========================================
// 5. GIAO DIỆN HỒ SƠ
// ==========================================

function buildRequestEmbed(r) {
  const fields = [
    {
      name: "Mã hồ sơ",
      value: `\`${r.id}\``,
      inline: false
    },
    {
      name: "Người đăng ký",
      value: `<@${r.userId}>`,
      inline: true
    },
    {
      name: "Tổ công tác",
      value: r.unitName,
      inline: true
    },
    {
      name: "Phương tiện",
      value: r.vehicle,
      inline: false
    },
    {
      name: "Lý do thực hiện nhiệm vụ",
      value: r.reason,
      inline: false
    },
    {
      name: "Thời gian thực hiện nhiệm vụ",
      value: r.duration,
      inline: false
    },
    {
      name: "Trạng thái hồ sơ",
      value: statusLabel(r.status),
      inline: false
    },
    {
      name: "Người xét duyệt",
      value: r.approverId
        ? `<@${r.approverId}>`
        : "Chưa có người xét duyệt",
      inline: false
    }
  ];

  if (r.decisionNote) {
    fields.push({
      name: "Nội dung kết quả khác",
      value: r.decisionNote,
      inline: false
    });
  }

  if (r.decidedAt) {
    fields.push({
      name: "Thời gian xử lý",
      value: `<t:${unix(r.decidedAt)}:F>`,
      inline: false
    });
  }

  fields.push({
    name: "Thời điểm gửi hồ sơ",
    value: `<t:${unix(r.createdAt)}:F>`,
    inline: false
  });

  return new EmbedBuilder()
    .setColor(statusColor(r.status))
    .setTitle("HCMCRP | CAND - YÊU CẦU CẤP PHƯƠNG TIỆN")
    .setDescription("CÔNG AN PHƯỜNG BẾN THÀNH")
    .addFields(fields)
    .setFooter({
      text: `HCMCRP CAND | Hồ sơ ${r.id} | Hệ thống quản lý`
    });
}

// ==========================================
// 6. BẢNG ĐĂNG KÝ PHƯƠNG TIỆN
// ==========================================

function buildPanel() {
  const embed = new EmbedBuilder()
    .setColor(0x172B4D)
    .setTitle("HCMCRP | CAND")
    .setDescription([
      "HỆ THỐNG ĐĂNG KÝ VÀ QUẢN LÝ PHƯƠNG TIỆN",
      "CÔNG AN PHƯỜNG BẾN THÀNH",
      "",
      "QUY TRÌNH ĐĂNG KÝ",
      "1. Lựa chọn tổ công tác.",
      "2. Lựa chọn phương tiện thuộc tổ.",
      "3. Điền đầy đủ thông tin nhiệm vụ.",
      "4. Gửi hồ sơ đến Ban Chỉ huy.",
      "5. Theo dõi kết quả xét duyệt.",
      "",
      "Việc gửi hồ sơ không đồng nghĩa với việc được cấp phương tiện.",
      "Chỉ sử dụng phương tiện sau khi được chấp thuận."
    ].join("\n"))
    .setFooter({
      text: "HCMCRP CAND | VEHICLE MANAGEMENT SYSTEM"
    });

  const menu = new StringSelectMenuBuilder()
    .setCustomId("vm_unit_select")
    .setPlaceholder("Lựa chọn tổ công tác")
    .addOptions(
      VEHICLE_UNITS.map(unit => ({
        label: unit.name,
        value: unit.key
      }))
    );

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(menu)
    ]
  };
}

// ==========================================
// 7. DANH SÁCH XE
// ==========================================

function buildVehicleMenu(unitKey) {
  const unit = getUnit(unitKey);

  const embed = new EmbedBuilder()
    .setColor(0x172B4D)
    .setTitle("LỰA CHỌN PHƯƠNG TIỆN")
    .setDescription(
      `Đơn vị: ${unit.name}\n\nVui lòng lựa chọn phương tiện đăng ký.`
    );

  const menu = new StringSelectMenuBuilder()
    .setCustomId(`vm_vehicle_select:${unitKey}`)
    .setPlaceholder("Lựa chọn phương tiện")
    .addOptions(
      unit.vehicles.map((vehicle, index) => ({
        label: vehicle,
        value: String(index)
      }))
    );

  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(menu)
    ]
  };
}

// ==========================================
// 8. BIỂU MẪU ĐĂNG KÝ
// ==========================================

function buildRequestModal(unitKey, vehicle) {
  const encodedVehicle = Buffer
    .from(vehicle)
    .toString("base64url");

  const modal = new ModalBuilder()
    .setCustomId(`vm_request_modal:${unitKey}:${encodedVehicle}`)
    .setTitle("ĐĂNG KÝ PHƯƠNG TIỆN");

  const reason = new TextInputBuilder()
    .setCustomId("reason")
    .setLabel("Lý do thực hiện nhiệm vụ")
    .setStyle(TextInputStyle.Paragraph)
    .setPlaceholder("Trình bày nhiệm vụ và mục đích sử dụng.")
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

// ==========================================
// 9. BIỂU MẪU KẾT QUẢ KHÁC
// ==========================================

function buildOtherModal(id) {
  const modal = new ModalBuilder()
    .setCustomId(`vm_other_modal:${id}`)
    .setTitle("GHI NHẬN KẾT QUẢ KHÁC");

  const note = new TextInputBuilder()
    .setCustomId("decision_note")
    .setLabel("Nội dung kết quả hoặc lý do")
    .setStyle(TextInputStyle.Paragraph)
    .setPlaceholder("Ghi rõ kết quả xử lý hoặc lý do.")
    .setRequired(true)
    .setMaxLength(1000);

  modal.addComponents(
    new ActionRowBuilder().addComponents(note)
  );

  return modal;
}

// ==========================================
// 10. NÚT XÉT DUYỆT
// ==========================================

function buildDecisionButtons(id, disabled = false) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`vm_decide:accepted:${id}`)
      .setLabel("Chấp nhận")
      .setStyle(ButtonStyle.Success)
      .setDisabled(disabled),

    new ButtonBuilder()
      .setCustomId(`vm_decide:rejected:${id}`)
      .setLabel("Từ chối")
      .setStyle(ButtonStyle.Danger)
      .setDisabled(disabled),

    new ButtonBuilder()
      .setCustomId(`vm_other:${id}`)
      .setLabel("Khác")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(disabled)
  );
}

// Sau khi xử lý, thay toàn bộ nút bằng thông báo kết quả.
function buildFinalComponents(r) {
  const label = {
    accepted: "ĐÃ CHẤP NHẬN",
    rejected: "ĐÃ TỪ CHỐI",
    other: "ĐÃ GHI NHẬN KẾT QUẢ KHÁC"
  }[r.status];

  const style = {
    accepted: ButtonStyle.Success,
    rejected: ButtonStyle.Danger,
    other: ButtonStyle.Secondary
  }[r.status];

  const button = new ButtonBuilder()
    .setCustomId(`vm_closed:${r.id}`)
    .setLabel(label)
    .setStyle(style)
    .setDisabled(true);

  return [
    new ActionRowBuilder().addComponents(button)
  ];
}

// ==========================================
// 11. PHÂN QUYỀN XÉT DUYỆT
// ==========================================

async function canApprove(interaction) {
  if (!interaction.inGuild()) return false;

  const member = await interaction.guild.members
    .fetch(interaction.user.id)
    .catch(() => null);

  if (!member) return false;

  const roleId = ENV.APPROVER_ROLE_ID;

  const hasRole =
    roleId &&
    !roleId.startsWith("PASTE_") &&
    member.roles.cache.has(roleId);

  const allowAdmins =
    (ENV.ALLOW_SERVER_ADMINS || "true").toLowerCase() === "true";

  const isAdmin = allowAdmins && (
    member.permissions.has(PermissionFlagsBits.Administrator) ||
    member.permissions.has(PermissionFlagsBits.ManageGuild)
  );

  return Boolean(hasRole || isAdmin);
}

// ==========================================
// 12. THÔNG BÁO KẾT QUẢ
// ==========================================

async function sendResult(r) {
  const channel = await client.channels
    .fetch(ENV.VEHICLE_REQUESTED_CHANNEL_ID)
    .catch(() => null);

  if (!channel || !channel.isTextBased()) {
    console.error("Không tìm thấy kênh thông báo kết quả.");
    return;
  }

  await channel.send({
    content:
      `<@${r.userId}> Hồ sơ ${r.id} đã được xử lý: ${statusLabel(r.status)}.`,
    embeds: [buildRequestEmbed(r)],
    allowedMentions: {
      users: [r.userId]
    }
  });
}

// ==========================================
// 13. CẬP NHẬT HỒ SƠ SAU XÉT DUYỆT
// ==========================================

async function updateReviewMessage(r) {
  const channel = await client.channels
    .fetch(r.bchChannelId)
    .catch(() => null);

  if (!channel || !r.bchMessageId) return;

  const message = await channel.messages
    .fetch(r.bchMessageId)
    .catch(() => null);

  if (!message) return;

  await message.edit({
    embeds: [buildRequestEmbed(r)],
    components: [buildFinalComponents(r)]
  });
}

// ==========================================
// 14. XỬ LÝ QUYẾT ĐỊNH
// ==========================================

async function finalizeRequest(interaction, id, status, note = null) {
  const r = requests[id];

  if (!r) {
    return interaction.reply({
      content: "Không tìm thấy hồ sơ.",
      ephemeral: true
    });
  }

  if (r.status !== "pending") {
    return interaction.reply({
      content: "Hồ sơ đã được xử lý và khóa. Không thể thay đổi kết quả.",
      ephemeral: true
    });
  }

  if (processingRequests.has(id)) {
    return interaction.reply({
      content: "Hồ sơ đang được một người khác xử lý. Vui lòng chờ.",
      ephemeral: true
    });
  }

  const authorized = await canApprove(interaction);

  if (!authorized) {
    return interaction.reply({
      content: "Bạn không có quyền xét duyệt hồ sơ.",
      ephemeral: true
    });
  }

  // Kiểm tra lại sau khi chờ xác minh quyền.
  if (r.status !== "pending" || processingRequests.has(id)) {
    return interaction.reply({
      content: "Hồ sơ đã được xử lý hoặc đang được người khác xét duyệt.",
      ephemeral: true
    });
  }

  processingRequests.add(id);

  try {
    r.status = status;
    r.approverId = interaction.user.id;
    r.decisionNote = note;
    r.decidedAt = Date.now();

    if (!Array.isArray(r.history)) {
      r.history = [];
    }

    r.history.push({
      status,
      approverId: interaction.user.id,
      note,
      at: r.decidedAt
    });

    saveRequests();

    // Cập nhật và khóa bảng xét duyệt.
    await interaction.update({
      embeds: [buildRequestEmbed(r)],
      components: buildFinalComponents(r)
    });

    await sendResult(r).catch(error => {
      console.error("Lỗi gửi thông báo kết quả:", error);
    });

  } catch (error) {
    console.error("Lỗi xử lý quyết định:", error);

    // Nếu đã ghi nhận quyết định thì không mở lại hồ sơ.
    if (interaction.isRepliable() &&
        !interaction.replied &&
        !interaction.deferred) {
      await interaction.reply({
        content: "Đã xảy ra lỗi khi cập nhật hồ sơ. Vui lòng báo quản trị viên.",
        ephemeral: true
      }).catch(() => {});
    }
  } finally {
    processingRequests.delete(id);
  }
}

// ==========================================
// 15. ĐĂNG KÝ SLASH COMMANDS
// ==========================================

async function registerCommands() {
  const commands = [
    new SlashCommandBuilder()
      .setName("taobangxe")
      .setDescription("Tạo bảng đăng ký phương tiện")
      .setDefaultMemberPermissions(
        PermissionFlagsBits.ManageGuild
      )
      .toJSON(),

    new SlashCommandBuilder()
      .setName("hosoxe")
      .setDescription("Tra cứu hồ sơ phương tiện")
      .addStringOption(option =>
        option
          .setName("ma")
          .setDescription("Mã hồ sơ cần tra cứu")
          .setRequired(true)
      )
      .toJSON()
  ];

  const rest = new REST({ version: "10" })
    .setToken(ENV.DISCORD_TOKEN);

  await rest.put(
    Routes.applicationGuildCommands(
      ENV.CLIENT_ID,
      ENV.GUILD_ID
    ),
    { body: commands }
  );

  console.log("Đã đăng ký Slash Commands.");
}

// ==========================================
// 16. KHI BOT KHỞI ĐỘNG
// ==========================================

client.once(Events.ClientReady, async () => {
  console.log(`Bot đang hoạt động: ${client.user.tag}`);

  try {
    await registerCommands();
  } catch (error) {
    console.error("Không đăng ký được lệnh Discord:", error);
  }

  console.log("Hệ thống quản lý phương tiện đã sẵn sàng.");
});

// ==========================================
// 17. XỬ LÝ TƯƠNG TÁC DISCORD
// ==========================================

client.on(Events.InteractionCreate, async interaction => {
  try {

    // --------------------------------------
    // SLASH COMMANDS
    // --------------------------------------

    if (interaction.isChatInputCommand()) {

      if (interaction.commandName === "taobangxe") {
        const channel = await client.channels
          .fetch(ENV.PANEL_CHANNEL_ID)
          .catch(() => null);

        if (!channel || !channel.isTextBased()) {
          return interaction.reply({
            content: "Không tìm thấy kênh đăng ký.",
            ephemeral: true
          });
        }

        await channel.send(buildPanel());

        return interaction.reply({
          content: "Đã tạo bảng đăng ký phương tiện.",
          ephemeral: true
        });
      }

      if (interaction.commandName === "hosoxe") {
        const id = interaction.options
          .getString("ma")
          .toUpperCase()
          .trim();

        const r = requests[id];

        if (!r) {
          return interaction.reply({
            content: "Không tìm thấy mã hồ sơ.",
            ephemeral: true
          });
        }

        return interaction.reply({
          embeds: [buildRequestEmbed(r)],
          ephemeral: true
        });
      }
    }

    // --------------------------------------
    // SELECT MENU
    // --------------------------------------

    if (interaction.isStringSelectMenu()) {

      if (interaction.customId === "vm_unit_select") {
        const unit = getUnit(interaction.values[0]);

        if (!unit) {
          return interaction.reply({
            content: "Tổ công tác không hợp lệ.",
            ephemeral: true
          });
        }

        return interaction.update(
          buildVehicleMenu(unit.key)
        );
      }

      if (interaction.customId.startsWith("vm_vehicle_select:")) {
        const unitKey = interaction.customId.split(":")[1];
        const unit = getUnit(unitKey);
        const index = Number(interaction.values[0]);

        if (
          !unit ||
          !Number.isInteger(index) ||
          !unit.vehicles[index]
        ) {
          return interaction.reply({
            content: "Phương tiện không hợp lệ.",
            ephemeral: true
          });
        }

        return interaction.showModal(
          buildRequestModal(unitKey, unit.vehicles[index])
        );
      }
    }

    // --------------------------------------
    // MODAL SUBMIT
    // --------------------------------------

    if (interaction.isModalSubmit()) {

      if (interaction.customId.startsWith("vm_request_modal:")) {
        const parts = interaction.customId.split(":");

        const unitKey = parts[1];
        const vehicle = Buffer
          .from(parts[2], "base64url")
          .toString("utf8");

        const unit = getUnit(unitKey);

        if (!unit || !getVehicle(unitKey, vehicle)) {
          return interaction.reply({
            content: "Thông tin phương tiện không hợp lệ.",
            ephemeral: true
          });
        }

        const id = makeId();

        const r = {
          id,
          guildId: interaction.guildId,
          userId: interaction.user.id,
          unitKey,
          unitName: unit.name,
          vehicle,
          reason: interaction.fields
            .getTextInputValue("reason").trim(),
          duration: interaction.fields
            .getTextInputValue("duration").trim(),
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

        const channel = await client.channels
          .fetch(ENV.BCH_CHANNEL_ID)
          .catch(() => null);

        if (!channel || !channel.isTextBased()) {
          delete requests[id];
          saveRequests();

          return interaction.reply({
            content: "Không gửi được hồ sơ đến kênh Ban Chỉ huy.",
            ephemeral: true
          });
        }

        const roleId = ENV.BCH_ROLE_ID;
        const validRole =
          roleId && !roleId.startsWith("PASTE_");

        const reviewMessage = await channel.send({
          content: validRole
            ? `<@&${roleId}> Có hồ sơ đăng ký phương tiện mới cần xét duyệt.`
            : "Có hồ sơ đăng ký phương tiện mới cần xét duyệt.",

          embeds: [buildRequestEmbed(r)],
          components: [buildDecisionButtons(id)],

          allowedMentions: {
            roles: validRole ? [roleId] : []
          }
        });
r.bchMessageId = reviewMessage.id;
        saveRequests();

        return interaction.reply({
          content:
            `Đã gửi hồ sơ ${id} đến Ban Chỉ huy. Vui lòng chờ kết quả.`,
          ephemeral: true
        });
      }

      if (interaction.customId.startsWith("vm_other_modal:")) {
        const id = interaction.customId.split(":")[1];

        const note = interaction.fields
          .getTextInputValue("decision_note")
          .trim();

        return finalizeRequest(
          interaction,
          id,
          "other",
          note
        );
      }
    }

    // --------------------------------------
    // BUTTONS
    // --------------------------------------

    if (interaction.isButton()) {

      if (interaction.customId.startsWith("vm_closed:")) {
        return interaction.reply({
          content: "Hồ sơ này đã kết thúc xét duyệt.",
          ephemeral: true
        });
      }

      if (interaction.customId.startsWith("vm_other:")) {
        const id = interaction.customId.split(":")[1];
        const r = requests[id];

        if (!r) {
          return interaction.reply({
            content: "Không tìm thấy hồ sơ.",
            ephemeral: true
          });
        }

        if (r.status !== "pending") {
          return interaction.reply({
            content: "Hồ sơ đã được xử lý và khóa.",
            ephemeral: true
          });
        }

        if (processingRequests.has(id)) {
          return interaction.reply({
            content: "Hồ sơ đang được người khác xử lý.",
            ephemeral: true
          });
        }

        if (!(await canApprove(interaction))) {
          return interaction.reply({
            content: "Bạn không có quyền xét duyệt.",
            ephemeral: true
          });
        }

        if (r.status !== "pending" || processingRequests.has(id)) {
          return interaction.reply({
            content: "Hồ sơ đã được xử lý hoặc đang được xét duyệt.",
            ephemeral: true
          });
        }

        return interaction.showModal(
          buildOtherModal(id)
        );
      }

      if (interaction.customId.startsWith("vm_decide:")) {
        const [, decision, id] =
          interaction.customId.split(":");

        if (!["accepted", "rejected"].includes(decision)) {
          return;
        }
 return finalizeRequest(
          interaction,
          id,
          decision
        );
      }
    }

  } catch (error) {
    console.error("LỖI XỬ LÝ TƯƠNG TÁC:", error);

    if (
      interaction.isRepliable() &&
      !interaction.replied &&
      !interaction.deferred
    ) {
      await interaction.reply({
        content: "Có lỗi hệ thống. Vui lòng báo quản trị viên.",
        ephemeral: true
      }).catch(() => {});
    }
  }
});

// ==========================================
// 18. KẾT NỐI DISCORD
// ==========================================

client.on(Events.Error, error => {
  console.error("Discord Client Error:", error);
});

process.on("unhandledRejection", error => {
  console.error("Unhandled Rejection:", error);
});

process.on("uncaughtException", error => {
  console.error("Uncaught Exception:", error);
});

client.login(ENV.DISCORD_TOKEN).catch(error => {
  console.error("Không thể đăng nhập Discord:", error);
  process.exit(1);
});
