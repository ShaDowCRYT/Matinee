module.exports = {
  expo: {
    owner: "shadoweeee",
    name: "Matinee",
    slug: "matinee",
    version: "1.0.0",
    scheme: "matinee",
    orientation: "portrait",
    userInterfaceStyle: "automatic",
    android: {
      package: "com.shadowcryt.matinee",
      predictiveBackGestureEnabled: false,
    },
    plugins: [
      "expo-router",
      "expo-font",
      "expo-dev-client",
      "expo-secure-store",
      "expo-web-browser",
      "@sentry/react-native/expo",
    ],
    extra: {
      router: {
        asyncRoutes: {
          web: true,
        },
      },
      eas: {
        projectId: "4ce739b8-412c-4975-a52a-13164c3b5fcb",
      },
    },
  },
};
