import page from "./index.html";

const requestedPort = Number.parseInt(Bun.env.PORT ?? "3000", 10);
const port = Number.isInteger(requestedPort) && requestedPort >= 0
  ? requestedPort
  : 3000;

const server = Bun.serve({
  port,
  development: true,
  routes: {
    "/": page,
  },
});

console.log(`Drawing app: ${server.url}`);
