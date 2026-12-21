import { useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { formatNumber } from './units';

export const colors = {
  bg: '#0E1118',
  card: '#171B24',
  raised: '#222835',
  line: '#2C3342',
  text: '#F2F4F8',
  muted: '#A0A9BA',
  accent: '#FF6B3D',
  onAccent: '#1A0D07',
  good: '#3FCF7F',
  danger: '#FF7A7A',
  weightLine: '#14A8B4',
  repsLine: '#C98A2B',
};

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Title({ children }: { children: ReactNode }) {
  return (
    <Text style={styles.title} accessibilityRole="header">
      {children}
    </Text>
  );
}

export function Heading({ children }: { children: ReactNode }) {
  return <Text style={styles.heading}>{children}</Text>;
}

export function Body({ children, muted }: { children: ReactNode; muted?: boolean }) {
  return <Text style={[styles.body, muted && { color: colors.muted }]}>{children}</Text>;
}

export function ErrorText({ children }: { children: ReactNode }) {
  return (
    <Text style={[styles.body, { color: colors.danger }]} accessibilityRole="alert">
      {children}
    </Text>
  );
}

type ButtonKind = 'primary' | 'secondary' | 'danger';

export function Button(props: {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  disabled?: boolean;
  busy?: boolean;
}) {
  const { label, onPress, kind = 'primary', disabled, busy } = props;
  const textColor = kind === 'primary' ? colors.onAccent : kind === 'danger' ? colors.danger : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: kind === 'primary' ? colors.accent : colors.raised },
        (disabled || pressed) && { opacity: 0.5 },
      ]}
    >
      {busy && <ActivityIndicator color={textColor} />}
      <Text style={[styles.buttonText, { color: textColor }]}>{label}</Text>
    </Pressable>
  );
}

/** Destructive actions need a second tap; the prompt resets itself after a few seconds. */
export function ConfirmButton({ label, confirmLabel, onConfirm }: {
  label: string;
  confirmLabel: string;
  onConfirm: () => void;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(timer);
  }, [armed]);
  return (
    <Button kind="danger" label={armed ? confirmLabel : label} onPress={() => (armed ? onConfirm() : setArmed(true))} />
  );
}

export function Chip({ label, selected, disabled, hint, onPress }: {
  label: string;
  selected?: boolean;
  /** Greyed out but still shown, so the option stays easy to find. */
  disabled?: boolean;
  /** Read out by VoiceOver, for example why the chip is greyed out. */
  hint?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      accessibilityHint={disabled ? hint : undefined}
      disabled={disabled}
      onPress={onPress}
      style={[styles.chip, selected && { backgroundColor: colors.text }, disabled && { opacity: 0.4 }]}
    >
      <Text style={[styles.chipText, selected && { color: colors.bg }]}>{label}</Text>
    </Pressable>
  );
}

export function Field({ style, ...props }: TextInputProps) {
  return <TextInput placeholderTextColor={colors.muted} {...props} style={[styles.input, style]} />;
}

/** A number input that keeps half-typed text ("62.") while reporting a clean number. */
export function NumberField({ value, onChange, label, decimal, blankZero, style }: {
  value: number | null;
  onChange: (value: number | null) => void;
  label: string;
  decimal?: boolean;
  /** Show 0 as an empty box. */
  blankZero?: boolean;
  style?: TextInputProps['style'];
}) {
  const parse = (text: string): number | null => {
    const n = Number(text.replace(',', '.'));
    return text.trim() === '' || !Number.isFinite(n) || n < 0 ? null : n;
  };
  const show = (n: number | null) => (n === null || (blankZero && n === 0) ? '' : formatNumber(n));
  const [text, setText] = useState(show(value));

  useEffect(() => {
    // Only overwrite what is typed when the value was changed from somewhere else.
    setText((current) => {
      const typed = parse(current) ?? (blankZero ? 0 : null);
      const same = typed === value || (typed !== null && value !== null && Math.abs(typed - value) < 0.06);
      return same ? current : show(value);
    });
  }, [value]);

  return (
    <Field
      accessibilityLabel={label}
      keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
      maxLength={6}
      selectTextOnFocus
      value={text}
      onChangeText={(next) => {
        const clean = next.replace(decimal ? /[^0-9.,]/g : /[^0-9]/g, '');
        setText(clean);
        onChange(parse(clean));
      }}
      style={style}
    />
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 16, padding: 16, gap: 12 },
  title: { color: colors.text, fontSize: 30, fontWeight: '800' },
  heading: { color: colors.text, fontSize: 18, fontWeight: '700' },
  body: { color: colors.text, fontSize: 15, lineHeight: 21 },
  button: {
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontSize: 16, fontWeight: '700' },
  chip: {
    backgroundColor: colors.raised,
    borderRadius: 22,
    minHeight: 44,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  chipText: { color: colors.text, fontSize: 14, fontWeight: '600' },
  input: {
    backgroundColor: colors.raised,
    color: colors.text,
    borderRadius: 10,
    minHeight: 44,
    paddingHorizontal: 12,
    // iOS zooms the page or looks cramped below 16.
    fontSize: 16,
  },
});
