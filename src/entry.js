const query = new URLSearchParams(location.search);
const root = document.querySelector("#trainer");
if (query.get("editor") === "1") {
  const { mountStudio } = await import("./game/studio.js");
  mountStudio(root);
} else if (query.get("lesson") === "1" || (location.hash && !query.has("game"))) {
  await import("./trainer/app.js");
} else {
  const { mountGame } = await import("./game/game.js");
  mountGame(root, { preview:query.get("preview") === "1", free:query.get("free") === "1" });
}
