require("dotenv").config();
const fs=require("node:fs"), path=require("node:path");
const {Client,GatewayIntentBits,REST,Routes,SlashCommandBuilder,EmbedBuilder,ActionRowBuilder,StringSelectMenuBuilder,ModalBuilder,TextInputBuilder,TextInputStyle,ButtonBuilder,ButtonStyle,PermissionFlagsBits}=require("discord.js");

const required=["DISCORD_TOKEN","CLIENT_ID","GUILD_ID","PANEL_CHANNEL_ID","BCH_CHANNEL_ID","APPROVER_ROLE_ID","RESULT_CHANNEL_ID"];
for(const k of required) if(!process.env[k]?.trim()){console.error(`[CONFIG] Missing ${k}`);process.exit(1);}
const E={token:process.env.DISCORD_TOKEN.trim(),client:process.env.CLIENT_ID.trim(),guild:process.env.GUILD_ID.trim(),panel:process.env.PANEL_CHANNEL_ID.trim(),bch:process.env.BCH_CHANNEL_ID.trim(),role:process.env.APPROVER_ROLE_ID.trim(),result:process.env.RESULT_CHANNEL_ID.trim(),admins:(process.env.ALLOW_SERVER_ADMINS||"false")==="true",name:process.env.BOT_NAME||"HCMCRP CAND | QUẢN LÝ PHƯƠNG TIỆN"};

const UNITS=[
 {key:"anttcs",name:"Lực lượng ANTTCS",groups:[{key:"anttcs_staff",name:"Cán bộ ANTTCS",vehicles:["Honda Future Đỏ","Verza ANTT"]}]},
 {key:"cap",name:"Công an phường (CAP)",groups:[
  {key:"cap_nco",name:"Cán bộ, Hạ sĩ quan CAP",vehicles:["Honda Future CAP"]},
  {key:"cap_officer",name:"Cấp Sĩ quan (SQ) CAP",vehicles:["Ô tô Bán tải CAP","Suzuki CAP","Các loại xe mô tô của CAP"]},
  {key:"cap_leader",name:"Trưởng, Phó Trưởng CAP",vehicles:["Honda Future CAP","Ô tô Bán tải CAP","Suzuki CAP","CB150 CSTT","Các loại xe mô tô của CAP"]}
 ]},
 {key:"cstt",name:"Cảnh sát trật tự",groups:[{key:"cstt_staff",name:"Cán bộ Cảnh sát trật tự",vehicles:["Honda NX500"]}]}
];
const STATUS={pending:"ĐANG CHỜ BAN CHỈ HUY XEM XÉT",approved:"ĐÃ ĐƯỢC CHẤP THUẬN",rejected:"KHÔNG ĐƯỢC CHẤP THUẬN",other:"KẾT QUẢ KHÁC / CẦN BỔ SUNG"};
const COLORS={pending:0xD6A23A,approved:0x23865A,rejected:0xB94343,other:0x64748B};
const dir=path.join(__dirname,"data"),file=path.join(dir,"requests.json");fs.mkdirSync(dir,{recursive:true});
function load(){try{const x=JSON.parse(fs.readFileSync(file,"utf8"));return Array.isArray(x)?x:[]}catch(e){if(e.code!=="ENOENT")console.error("[DATA]",e);return[]}}
let records=load();
function save(){const t=file+".tmp";fs.writeFileSync(t,JSON.stringify(records,null,2));fs.renameSync(t,file)}
function id(uk,gk){
 const prefix=({anttcs:"ANTTCS",cap_nco:"CAPBT",cap_officer:"CAPSQ",cap_leader:"CAPTP",cstt_staff:"CSTT"})[gk]||"PT";
 const year=new Date().getFullYear();
 const re=new RegExp(`^${prefix}-(\\d+)(\\d{4})$`);
 let max=0;
 for(const r of records){const m=String(r.id||"").match(re);if(m&&Number(m[2])===year)max=Math.max(max,Number(m[1]));}
 return `${prefix}-${String(max+1).padStart(3,"0")}${year}`;
}
function unit(k){return UNITS.find(x=>x.key===k)}
function group(u,k){return u?.groups.find(x=>x.key===k)}
function rec(k){return records.find(x=>x.id===k)}
function clean(x,n=1000){x=String(x||"").trim()||"Không cung cấp";return x.length>n?x.slice(0,n-1)+"…":x}
const client=new Client({intents:[GatewayIntentBits.Guilds]});
function canApprove(i){const roles=i.member?.roles,has=Array.isArray(roles)?roles.includes(E.role):!!roles?.cache?.has(E.role);return has||(E.admins&&!!i.memberPermissions?.has(PermissionFlagsBits.Administrator))}
function panel(){return new EmbedBuilder().setColor(0x10263D)
 .setTitle("CỔNG ĐĂNG KÝ SỬ DỤNG PHƯƠNG TIỆN")
 .setDescription([
  "**HỆ THỐNG TIẾP NHẬN ĐỀ NGHỊ PHƯƠNG TIỆN CÔNG TÁC**",
  "Bảng đăng ký được công khai để thành viên đủ điều kiện gửi đề nghị. Vui lòng đọc kỹ hướng dẫn và quy định trước khi thao tác.", "",
  "**I. HƯỚNG DẪN ĐĂNG KÝ**",
  "1. Chọn đúng lực lượng, đơn vị đang công tác.",
  "2. Chọn đúng cấp bậc hoặc chức vụ hiện tại.",
  "3. Chọn phương tiện nằm trong danh sách được phép đăng ký.",
  "4. Nhập rõ lý do, nội dung nhiệm vụ và thời gian cần sử dụng.",
  "5. Kiểm tra thông tin rồi gửi hồ sơ để Ban Chỉ huy xem xét.",
  "6. Theo dõi kết quả tại kênh thông báo được chỉ định. Mỗi hồ sơ có một mã riêng để tra cứu.", "",
  "**II. QUY ĐỊNH SỬ DỤNG PHƯƠNG TIỆN**",
  "1. Đăng ký đúng lực lượng, cấp bậc/chức vụ và phương tiện được phép.",
  "2. Thông tin kê khai phải trung thực, đầy đủ; không đăng ký thay hoặc sử dụng sai mục đích.",
  "3. Nêu rõ nhiệm vụ, thời gian và nhu cầu sử dụng; không gửi nội dung chung chung hoặc không liên quan công tác.",
  "4. Chỉ được sử dụng phương tiện sau khi Ban Chỉ huy chấp thuận và theo đúng phạm vi đã duyệt.",
  "5. Khi thay đổi nhiệm vụ hoặc thời gian, phải báo cáo người có thẩm quyền để được hướng dẫn.",
  "6. Người đăng ký chịu trách nhiệm về nội dung kê khai và việc chấp hành quy định khi sử dụng.", "",
  "**III. LƯU Ý**",
  "• Gửi hồ sơ không đồng nghĩa với việc được phép sử dụng phương tiện.",
  "• Hồ sơ thiếu thông tin có thể bị yêu cầu bổ sung hoặc không được chấp thuận.",
  "• Không tự ý chỉnh sửa mã hồ sơ hoặc gửi lặp nhiều lần cho cùng một nhu cầu.", "",
  "**Chọn lực lượng công tác ở danh sách bên dưới để bắt đầu.**"
 ].join("\n")).setFooter({text:E.name});}
function panelRows(){return[new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId("vr:unit").setPlaceholder("Chọn lực lượng công tác").addOptions(UNITS.map(x=>({label:x.name,value:x.key}))))]}
function embed(r){const e=new EmbedBuilder().setColor(COLORS[r.status]||0x10263D).setTitle(`PHIẾU ĐỀ NGHỊ PHƯƠNG TIỆN | ${r.id}`).setDescription("HỒ SƠ TIẾP NHẬN VÀ XEM XÉT").addFields(
{name:"Người đề nghị",value:`<@${r.userId}>`,inline:true},{name:"Lực lượng",value:clean(r.unit,200),inline:true},
{name:"Cấp bậc / chức vụ",value:clean(r.group,200)},{name:"Phương tiện",value:clean(r.vehicle,200)},
{name:"Lý do / nhiệm vụ",value:clean(r.reason)},{name:"Thời gian đề nghị",value:clean(r.duration,200)},
{name:"Kết quả",value:STATUS[r.status]},{name:"Người xử lý",value:r.approverId?`<@${r.approverId}>`:"Chưa xử lý"}
).setTimestamp(new Date(r.createdAt)).setFooter({text:E.name});if(r.note)e.addFields({name:"Ghi chú BCH",value:clean(r.note)});if(r.decidedAt)e.addFields({name:"Thời điểm xử lý",value:`<t:${Math.floor(new Date(r.decidedAt).getTime()/1000)}:F>`});return e}
function buttons(r){const d=r.status!=="pending";return[new ActionRowBuilder().addComponents(
new ButtonBuilder().setCustomId(`vr:decision:approved:${r.id}`).setLabel("CHẤP THUẬN").setStyle(ButtonStyle.Success).setDisabled(d),
new ButtonBuilder().setCustomId(`vr:decision:rejected:${r.id}`).setLabel("KHÔNG CHẤP THUẬN").setStyle(ButtonStyle.Danger).setDisabled(d),
new ButtonBuilder().setCustomId(`vr:decision:other:${r.id}`).setLabel("YÊU CẦU BỔ SUNG / KHÁC").setStyle(ButtonStyle.Secondary).setDisabled(d))]}
async function resultPost(r){const e=new EmbedBuilder().setColor(COLORS[r.status]).setTitle(`THÔNG BÁO KẾT QUẢ | ${r.id}`).setDescription([
`Người đề nghị: <@${r.userId}>`,`Lực lượng: **${r.unit}**`,`Cấp bậc / chức vụ: **${r.group}**`,`Phương tiện: **${r.vehicle}**`,"",`**KẾT QUẢ: ${STATUS[r.status]}**`,r.note?`Ghi chú: ${clean(r.note,800)}`:"",`Người xử lý: <@${r.approverId}>`
].filter(Boolean).join("\n")).setTimestamp(new Date(r.decidedAt)).setFooter({text:E.name});
try{const c=await client.channels.fetch(E.result);if(!c?.isTextBased())throw Error("RESULT_CHANNEL_ID invalid");await c.send({content:`<@${r.userId}> Hồ sơ của bạn đã có kết quả.`,embeds:[e],allowedMentions:{users:[r.userId]}})}catch(err){console.error("[RESULT]",err);try{await(await client.users.fetch(r.userId)).send({embeds:[e]})}catch(dm){console.error("[DM]",dm.message)}}}
async function reply(i,p){try{if(i.replied||i.deferred)await i.followUp(p);else await i.reply(p)}catch(e){console.error("[REPLY]",e.message)}}
async function finish(i,r,status,note=""){if(r.status!=="pending")return reply(i,{content:"Hồ sơ đã được xử lý trước đó.",ephemeral:true});r.status=status;r.approverId=i.user.id;r.decidedAt=new Date().toISOString();r.note=note||null;save();try{await i.update({embeds:[embed(r)],components:buttons(r)})}catch(e){console.error("[UPDATE]",e);await reply(i,{content:"Đã lưu kết quả nhưng không sửa được tin nhắn duyệt. Kiểm tra quyền bot.",ephemeral:true})}await resultPost(r);console.log(`[DECISION] ${r.id}: ${STATUS[status]}`)}
async function commands(){const list=[
new SlashCommandBuilder().setName("taobangxe").setDescription("Đăng bảng lựa chọn phương tiện công khai.").setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
new SlashCommandBuilder().setName("hosoxe").setDescription("Tra cứu hồ sơ.").addStringOption(o=>o.setName("ma").setDescription("Mã hồ sơ").setRequired(true)),
new SlashCommandBuilder().setName("thongke").setDescription("Thống kê hồ sơ.").setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
].map(x=>x.toJSON());await new REST({version:"10"}).setToken(E.token).put(Routes.applicationGuildCommands(E.client,E.guild),{body:list})}
client.once("ready",async()=>{console.log(`[READY] ${client.user.tag}; loaded ${records.length} records`);try{await commands();console.log("[COMMANDS] Registered")}catch(e){console.error("[COMMANDS]",e)}});
client.on("interactionCreate",async i=>{try{
if(i.isChatInputCommand()){
if(i.commandName==="taobangxe"){if(!i.memberPermissions?.has(PermissionFlagsBits.ManageGuild))return reply(i,{content:"Bạn không có quyền tạo bảng.",ephemeral:true});const c=await client.channels.fetch(E.panel);if(!c?.isTextBased())return reply(i,{content:"Kênh bảng không hợp lệ.",ephemeral:true});await c.send({embeds:[panel()],components:panelRows()});return reply(i,{content:`Đã đăng bảng công khai tại <#${E.panel}>.`,ephemeral:true})}
if(i.commandName==="hosoxe"){const r=rec(i.options.getString("ma",true).trim().toUpperCase());if(!r)return reply(i,{content:"Không tìm thấy hồ sơ.",ephemeral:true});if(r.userId!==i.user.id&&!canApprove(i)&&!i.memberPermissions?.has(PermissionFlagsBits.ManageGuild))return reply(i,{content:"Bạn không có quyền xem hồ sơ.",ephemeral:true});return reply(i,{embeds:[embed(r)],ephemeral:true})}
if(i.commandName==="thongke"){const n=s=>records.filter(x=>x.status===s).length;const e=new EmbedBuilder().setColor(0x10263D).setTitle("THỐNG KÊ HỒ SƠ").addFields({name:"Tổng",value:String(records.length),inline:true},{name:"Chờ duyệt",value:String(n("pending")),inline:true},{name:"Chấp thuận",value:String(n("approved")),inline:true},{name:"Không chấp thuận",value:String(n("rejected")),inline:true},{name:"Khác / bổ sung",value:String(n("other")),inline:true});return reply(i,{embeds:[e],ephemeral:true})}}
if(i.isStringSelectMenu()&&i.customId==="vr:unit"){const u=unit(i.values[0]);if(!u)return reply(i,{content:"Lực lượng không hợp lệ.",ephemeral:true});const m=new StringSelectMenuBuilder().setCustomId(`vr:group:${u.key}`).setPlaceholder("Chọn cấp bậc / chức vụ").addOptions(u.groups.map(g=>({label:g.name,value:g.key})));return reply(i,{content:`Lực lượng: **${u.name}**\nChọn cấp bậc / chức vụ:`,components:[new ActionRowBuilder().addComponents(m)],ephemeral:true})}
if(i.isStringSelectMenu()&&i.customId.startsWith("vr:group:")){const u=unit(i.customId.split(":")[2]),g=group(u,i.values[0]);if(!u||!g)return reply(i,{content:"Nhóm chức vụ không hợp lệ.",ephemeral:true});const m=new StringSelectMenuBuilder().setCustomId(`vr:vehicle:${u.key}:${g.key}`).setPlaceholder("Chọn phương tiện được phép").addOptions(g.vehicles.map((v,n)=>({label:v,value:String(n)})));return reply(i,{content:`Chức vụ: **${g.name}**\nChọn phương tiện:`,components:[new ActionRowBuilder().addComponents(m)],ephemeral:true})}
if(i.isStringSelectMenu()&&i.customId.startsWith("vr:vehicle:")){const[, ,uk,gk]=i.customId.split(":"),u=unit(uk),g=group(u,gk),v=g?.vehicles[Number(i.values[0])];if(!u||!g||!v)return reply(i,{content:"Phương tiện không hợp lệ.",ephemeral:true});const modal=new ModalBuilder().setCustomId(`vr:form:${uk}:${gk}:${g.vehicles.indexOf(v)}`).setTitle("Thông tin đề nghị sử dụng xe");const a=new TextInputBuilder().setCustomId("reason").setLabel("Lý do / nội dung nhiệm vụ").setStyle(TextInputStyle.Paragraph).setMinLength(5).setMaxLength(1000).setRequired(true);const b=new TextInputBuilder().setCustomId("duration").setLabel("Thời gian đề nghị sử dụng").setStyle(TextInputStyle.Short).setMaxLength(200).setRequired(true);modal.addComponents(new ActionRowBuilder().addComponents(a),new ActionRowBuilder().addComponents(b));return i.showModal(modal)}
if(i.isModalSubmit()&&i.customId.startsWith("vr:form:")){const[, ,uk,gk,ix]=i.customId.split(":"),u=unit(uk),g=group(u,gk),v=g?.vehicles[Number(ix)];if(!u||!g||!v)return reply(i,{content:"Dữ liệu đăng ký không hợp lệ.",ephemeral:true});const r={id:id(uk,gk),userId:i.user.id,unit:u.name,group:g.name,vehicle:v,reason:i.fields.getTextInputValue("reason").trim(),duration:i.fields.getTextInputValue("duration").trim(),status:"pending",createdAt:new Date().toISOString(),approverId:null,decidedAt:null,note:null};const c=await client.channels.fetch(E.bch);if(!c?.isTextBased())return reply(i,{content:"Kênh BCH chưa cấu hình đúng.",ephemeral:true});const msg=await c.send({content:`<@&${E.role}> Có đề nghị phương tiện mới cần xem xét.`,embeds:[embed(r)],components:buttons(r),allowedMentions:{roles:[E.role]}});r.messageId=msg.id;records.push(r);save();return reply(i,{content:`Đã gửi đề nghị đến BCH.\n**Mã hồ sơ:** ${r.id}\nKết quả sẽ được thông báo tại kênh kết quả đã cấu hình.`,ephemeral:true})}
if(i.isButton()&&i.customId.startsWith("vr:decision:")){const[, ,s,rid]=i.customId.split(":"),r=rec(rid);if(!r)return reply(i,{content:"Không tìm thấy hồ sơ.",ephemeral:true});if(!canApprove(i))return reply(i,{content:"Bạn không có quyền xử lý hồ sơ.",ephemeral:true});if(r.status!=="pending")return reply(i,{content:"Hồ sơ đã được xử lý.",ephemeral:true});if(!["approved","rejected","other"].includes(s))return reply(i,{content:"Kết quả không hợp lệ.",ephemeral:true});if(s==="other"){const m=new ModalBuilder().setCustomId(`vr:note:${r.id}`).setTitle("Ghi chú / yêu cầu bổ sung"),t=new TextInputBuilder().setCustomId("note").setLabel("Nội dung phản hồi").setStyle(TextInputStyle.Paragraph).setMaxLength(1000).setRequired(true);m.addComponents(new ActionRowBuilder().addComponents(t));return i.showModal(m)}return finish(i,r,s)}
if(i.isModalSubmit()&&i.customId.startsWith("vr:note:")){const r=rec(i.customId.split(":")[2]);if(!r)return reply(i,{content:"Không tìm thấy hồ sơ.",ephemeral:true});if(!canApprove(i))return reply(i,{content:"Bạn không có quyền xử lý.",ephemeral:true});return finish(i,r,"other",i.fields.getTextInputValue("note").trim())}
}catch(e){console.error("[INTERACTION]",e);await reply(i,{content:"Có lỗi xử lý. Vui lòng báo quản trị viên.",ephemeral:true})}});
client.on("error",e=>console.error("[CLIENT]",e));process.on("unhandledRejection",e=>console.error("[UNHANDLED]",e));process.on("uncaughtException",e=>console.error("[FATAL]",e));client.login(E.token);
