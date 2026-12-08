import { definePluginApp } from "@get-bb/plugin-sdk/app";
import { mountWeather } from "./mount.mjs";

export default definePluginApp(app => {
  app.contentScripts.register({
    id: "antigravity-weather",
    mount({ signal }) {
      return mountWeather({ signal });
    },
  });
});
