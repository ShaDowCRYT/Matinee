import { AppState } from "react-native";
import * as WebBrowser from "expo-web-browser";

export async function openPaymentBrowser(url: string): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    let leftApp = false;

    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background" || state === "inactive") {
        leftApp = true;
      } else if (state === "active" && leftApp) {
        finish();
      }
    });

    function finish(): void {
      if (settled) return;
      settled = true;
      sub.remove();
      resolve();
    }

    WebBrowser.openBrowserAsync(url)
      .then((result) => {
        if (AppState.currentState !== "active") {
          leftApp = true;
        }
        if (
          result.type === WebBrowser.WebBrowserResultType.CANCEL ||
          result.type === WebBrowser.WebBrowserResultType.DISMISS
        ) {
          finish();
        }
      })
      .catch(() => finish());
  });
}
