import React, { useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { useTheme } from "../../theme/useTheme";
import { tokens } from "../../theme/tokens";
import { Text } from "../Text";
import { Icon } from "../Icon";
import type { InputProps } from "./types";

export function Input({ kind = "text", label, value, onChangeText, placeholder, error, disabled = false, accessibilityLabel, onClear, autoComplete, autoFocus, returnKeyType, onSubmitEditing, inputRef }: InputProps) {
  const { color } = useTheme();
  const [focused, setFocused] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const isSearch = kind === "search";
  const isPassword = kind === "password";
  const borderColor = error ? color.statusError : focused ? color.accentDefault : color.borderStrong;
  const borderWidth = error || focused ? 2 : 1;

  return (
    <View style={{ width: "100%" }}>
      {label ? <Text variant="callout" color="textSecondary" style={{ marginBottom: tokens.space.xs }}>{label}</Text> : null}
      <View style={{ minHeight: 48, flexDirection: "row", alignItems: "center", borderColor, borderWidth, borderRadius: isSearch ? tokens.radius.full : tokens.radius.md, backgroundColor: color.surfaceRaised, paddingHorizontal: tokens.space.md }}>
        {isSearch ? <View style={{ marginRight: tokens.space.xs }}><Icon name="search" color="textSecondary" accessibilityLabel="Search" /></View> : null}
        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={color.textSecondary}
          editable={!disabled}
          secureTextEntry={isPassword && !showPassword}
          accessibilityLabel={accessibilityLabel}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[{ flex: 1, minHeight: 44, color: color.textPrimary, paddingVertical: tokens.space.xs }, tokens.type.body]}
        />
        {isPassword ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={showPassword ? "Hide password" : "Show password"}
            onPress={() => setShowPassword((v) => !v)}
            hitSlop={8}
            style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}
          >
            <Icon name={showPassword ? "eye-off" : "eye"} color="textSecondary" />
          </Pressable>
        ) : null}
        {isSearch && value.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            onPress={onClear ?? (() => onChangeText(""))}
            hitSlop={8}
            style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}
          >
            <Icon name="close" color="textSecondary" />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <View style={{ flexDirection: "row", alignItems: "center", marginTop: tokens.space.xs, gap: tokens.space.xs }}>
          <Icon name="alert" size="sm" color="statusError" accessibilityLabel="Error" />
          <Text variant="caption" color="statusError">{error}</Text>
        </View>
      ) : null}
    </View>
  );
}

export type { InputProps } from "./types";
