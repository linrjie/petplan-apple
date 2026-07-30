import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { theme } from '../constants/theme';

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  error: Error | null;
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = {
    error: null,
  };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (__DEV__) {
      console.error('PetPlan render error', error, info.componentStack);
    }
  }

  render() {
    if (this.state.error) {
      return (
        <View style={styles.screen}>
          <Text style={styles.title}>页面刚刚卡住了</Text>
          <Text style={styles.body}>
            数据还在本机。可以先回到应用，再继续整理课表。
          </Text>
          <Text style={styles.errorText}>页面暂时无法显示，请返回应用后重试。</Text>
          <Pressable style={styles.button} onPress={() => this.setState({ error: null })}>
            <Text style={styles.buttonText}>回到 PetPlan</Text>
          </Pressable>
        </View>
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    padding: theme.spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.background,
  },
  title: {
    color: theme.colors.text,
    fontSize: 24,
    fontWeight: '900',
  },
  body: {
    marginTop: theme.spacing.md,
    color: theme.colors.muted,
    lineHeight: 22,
    textAlign: 'center',
  },
  errorText: {
    marginTop: theme.spacing.md,
    color: theme.colors.danger,
    lineHeight: 18,
    textAlign: 'center',
    fontSize: 12,
  },
  button: {
    marginTop: theme.spacing.lg,
    minHeight: 46,
    minWidth: 140,
    borderRadius: theme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primary,
  },
  buttonText: {
    color: '#FFFFFF',
    fontWeight: '900',
  },
});
