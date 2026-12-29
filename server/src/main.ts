import { config } from "./config";
import { connect } from "./db";
import { createApp } from "./app";
async function main() {
  const disconnect = await connect(config.MONGODB_URI);
  const app = createApp();
  await app.runner.recover();
  app.http.listen(
    config.PORT,
    config.BIND_HOST ??
      (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1"),
    () => console.log("Auction Wars http://127.0.0.1:" + config.PORT),
  );
  async function close() {
    await app.close();
    await disconnect();
    process.exit(0);
  }
  process.once("SIGTERM", close);
  process.once("SIGINT", close);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
