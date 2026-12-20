# Signed Meet

基于 [LiveKit Meet](https://github.com/livekit-examples/meet) 的非官方修改版，
沿用 Apache-2.0（见 LICENSE）。新增中文入会、限时邀请、网络统计和可选录制。
本版使用独立存储接口和渐变背景，不含生产配置、用户数据或运维系统。

## 本地试用

准备 Node.js 22、pnpm 10.18.2 和 LiveKit 服务。复制 .env.example 为 .env.local，
填写浏览器可连接的 LIVEKIT_URL（wss）、服务端 API 凭据及独立的 MEET_SIGN_SECRET
（用 openssl rand -hex 32 生成）。不要提交配置。运行：

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm dev
# 在另一终端签发三小时有效的邀请
node --env-file=.env.local invite.mjs http://localhost:3000 demo
```

持链接者可入会，请私下分享。生产部署使用 HTTPS，保护请求日志中的访问参数。
服务按 IP 保存昵称（同网络可能共用），并记录会议质量事件；配置 MEET_NICK_DB、MEET_LOG_DIR 为非公开可写路径，
告知参会人并制定清理策略。生产构建用 pnpm build。

## 录制（默认不启用）

启用前征得参会人同意。配置 LiveKit Egress、LIVEKIT_API_URL（HTTP API）及
/api/record/webhook 回调。将 MEET_REC_DIR 目录与 Egress 的 MEET_REC_OUT
共享。MEET_STORAGE_BIN 指向自行部署的可信可执行程序，接受以下参数：
up FILE KEY、head KEY、sign KEY SECONDS、rm KEY。最后一行输出 JSON，
成功返回 {"ok":true}，签名另附 url，失败返回 {"ok":false,"msg":"..."}。
上传确认后删除本地副本。请另设对象生命周期策略，不要仅依赖回调清理。
