import React from "react";
import { StyleSheet, View } from "react-native";

import { captureBoundaryError } from "../../lib/sentry";
import { useTheme } from "../../theme/useTheme";
import { EmptyState } from "../EmptyState";

type ErrorBoundaryState = { failed: boolean };

function BoundaryFallback({ onReset }: { onReset: () => void }) {
  const { color } = useTheme();
  return (
    <View style={[styles.root, { backgroundColor: color.bg }]}>
      <EmptyState
        type="error"
        title="Something went wrong"
        body="Something went wrong. Try again."
        actionLabel="Try again"
        onAction={onReset}
        actionVariant="primary"
        accessibilityLabel="Something went wrong. Try again."
      />
    </View>
  );
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true };
  }

  componentDidCatch(): void {
    captureBoundaryError();
  }

  render(): React.ReactNode {
    if (this.state.failed) {
      return <BoundaryFallback onReset={() => this.setState({ failed: false })} />;
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: "center",
  },
});
