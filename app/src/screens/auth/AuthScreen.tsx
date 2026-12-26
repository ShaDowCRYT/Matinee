import React, { useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { TextInput } from "react-native";

import { Button } from "../../components/Button";
import { Card } from "../../components/Card";
import { FormAlert, type FormAlertTone } from "../../components/FormAlert";
import { Input } from "../../components/Input";
import { Text } from "../../components/Text";
import { Ticker } from "../../components/Ticker";
import { TopBar } from "../../components/TopBar";
import { tokens } from "../../theme/tokens";
import { useTheme } from "../../theme/useTheme";
import { useReducedMotion } from "../../lib/useReducedMotion";
import { haptic } from "../../lib/haptics";
import { ApiError, mapApiError, NetworkError, TimeoutError } from "../../api/errors";
import { authActions } from "../../features/auth/actions";
import { isPasswordLengthValid, passwordHint, passwordTooShortError } from "../../features/auth/password";
import { useNowPlayingTitles } from "../../features/movies/nowPlaying";

export type AuthModeScreen = "sign-in" | "sign-up";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AuthScreen({ mode }: { mode: AuthModeScreen }) {
  const router = useRouter();
  const params = useLocalSearchParams<{ next?: string }>();
  const { color } = useTheme();
  const reduceMotion = useReducedMotion();
  const titles = useNowPlayingTitles();
  const passwordRef = useRef<React.ElementRef<typeof TextInput>>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailError, setEmailError] = useState<string | undefined>();
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [alert, setAlert] = useState<{ tone: FormAlertTone; message: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const isSignUp = mode === "sign-up";
  const eyebrow = isSignUp ? "CREATE ACCOUNT" : "SIGN IN";
  const headlineLead = isSignUp ? "Your seat is " : "Welcome back to ";
  const headlineAccent = isSignUp ? "already waiting." : "the good seats.";
  const subtitle = isSignUp
    ? "One account for every film, every cinema, and every ticket you book."
    : "Pick up where you left off. Your tickets are saved to your account.";
  const submitLabel = isSignUp ? "Create account" : "Sign in";
  const loadingLabel = isSignUp ? "Creating account…" : "Signing in…";

  async function submit(): Promise<void> {
    setEmailError(undefined);
    setPasswordError(undefined);
    setAlert(null);

    const trimmed = email.trim().toLowerCase();
    let invalid = false;
    if (!EMAIL_RE.test(trimmed) || trimmed.length > 254) {
      setEmailError("Enter a valid email address.");
      invalid = true;
    }
    if (!isPasswordLengthValid(password)) {
      setPasswordError(passwordTooShortError);
      invalid = true;
    }
    if (invalid) {
      void haptic("warning", reduceMotion);
      return;
    }

    setLoading(true);
    try {
      if (isSignUp) {
        await authActions.signUp(trimmed, password);
      } else {
        await authActions.signIn(trimmed, password);
      }
      void haptic("light", reduceMotion);
      const next = typeof params.next === "string" ? params.next : undefined;
      router.replace((next || "/(tabs)") as never);
    } catch (error) {
      void haptic("warning", reduceMotion);
      if (error instanceof ApiError) {
        if (error.code === "EMAIL_TAKEN") {
          setEmailError("This email already has an account. Sign in instead.");
        } else if (error.code === "WEAK_PASSWORD") {
          setPasswordError(mapApiError(error).copy);
        } else if (error.code === "INVALID_CREDENTIALS") {
          setAlert({
            tone: "error",
            message: "That email and password don't match. Check them and try again.",
          });
        } else if (error.code === "RATE_LIMITED") {
          const minutes = Math.max(1, Math.ceil((error.retryAfterSeconds ?? 60) / 60));
          setAlert({
            tone: "busy",
            message: isSignUp
              ? `Too many attempts. Try again in ${minutes} minutes.`
              : `Too many sign-in attempts. Try again in ${minutes} minutes.`,
          });
        } else {
          const mapped = mapApiError(error);
          setAlert({
            tone: mapped.kind === "busy" ? "busy" : "error",
            message: mapped.copy,
          });
        }
      } else if (error instanceof NetworkError || error instanceof TimeoutError) {
        setAlert({ tone: "error", message: "No connection. Check your internet and try again." });
      } else {
        setAlert({ tone: "error", message: mapApiError(error).copy });
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: color.bg }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <TopBar showBack rightLabel="MATINEE" onBack={() => router.back()} />
      <Ticker titles={titles} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingHorizontal: tokens.space.lg, paddingTop: tokens.space["2xl"] }}>
        <View style={{ gap: tokens.space.md }}>
          <Text variant="overline" color="textSecondary">{eyebrow}</Text>
          <Text variant="display" color="textPrimary">
            {headlineLead}
            <Text variant="displayItalic" color="textAccent">{headlineAccent}</Text>
          </Text>
          <Text variant="body" color="textSecondary">{subtitle}</Text>
          <View style={{ height: 1, backgroundColor: color.borderSubtle }} />

          <Input
            kind="text"
            label="Email"
            value={email}
            onChangeText={(value) => { setEmail(value); setEmailError(undefined); }}
            placeholder="you@example.com"
            error={emailError}
            accessibilityLabel="Email"
            autoComplete="email"
            returnKeyType="next"
            onSubmitEditing={() => passwordRef.current?.focus()}
          />
          <Input
            inputRef={passwordRef}
            kind="password"
            label="Password"
            value={password}
            onChangeText={(value) => { setPassword(value); setPasswordError(undefined); }}
            placeholder={isSignUp ? "Create a password" : "Your password"}
            error={passwordError}
            accessibilityLabel="Password"
            autoComplete={isSignUp ? "new-password" : "current-password"}
            returnKeyType="done"
            onSubmitEditing={() => void submit()}
          />
          {isSignUp && !passwordError ? (
            <Text variant="caption" color="textSecondary">{passwordHint}</Text>
          ) : null}

          {alert ? <FormAlert tone={alert.tone} message={alert.message} /> : null}
          <Button
            label={loading ? loadingLabel : submitLabel}
            onPress={() => void submit()}
            loading={loading}
            disabled={alert?.tone === "busy"}
            accessibilityLabel={submitLabel}
          />
        </View>

        <View style={{ flex: 1, minHeight: tokens.space["2xl"] }} />

        <Card
          variant="tappable"
          accessibilityLabel={isSignUp ? "Already have an account? Sign in to see your tickets" : "New to Matinee? Create an account in under a minute"}
          onPress={() => router.replace(isSignUp ? "/(auth)/sign-in" : "/(auth)/sign-up")}
          style={{ marginBottom: tokens.space.xl }}
        >
          <View style={{ gap: tokens.space.xxs }}>
            <Text variant="headline" color="textPrimary">
              {isSignUp ? "Already have an account?" : "New to Matinee?"}
            </Text>
            <Text variant="body" color="textSecondary">
              {isSignUp ? "Sign in to see your tickets" : "Create an account in under a minute"}
            </Text>
          </View>
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
