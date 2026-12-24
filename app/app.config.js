module.exports = {
  expo: {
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
    plugins: ["expo-router", "expo-font", "expo-dev-client"],
    extra: {
      router: {
        asyncRoutes: {
          web: true,
        },
      },
    },
  },
};
