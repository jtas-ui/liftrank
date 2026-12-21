import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { askCoach, type CoachMessage, suggestedQuestions, workoutSnapshot } from './coachChat';
import { getExercise } from './exercises';
import type { Profile, Workout } from './types';
import { Body, Button, Chip, colors, ErrorText, Field, Title } from './ui';

/** A chat with the AI coach about the workout in progress. */
export function AskCoachSheet({ visible, focusId, workout, profile, history, apiKey, messages, onMessages, onClose }: {
  visible: boolean;
  /** The exercise the chat was opened from, if any. */
  focusId: string | null;
  workout: Workout;
  profile: Profile;
  history: Workout[];
  apiKey: string;
  messages: CoachMessage[];
  onMessages: (messages: CoachMessage[]) => void;
  onClose: () => void;
}) {
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    if (visible) setTimeout(() => scroll.current?.scrollToEnd({ animated: false }), 50);
  }, [visible, messages.length, busy]);

  const send = async (text: string) => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError(null);
    setQuestion('');
    try {
      const snapshot = workoutSnapshot(workout, profile, history, focusId);
      onMessages(await askCoach(messages, text, snapshot, apiKey, Platform.OS === 'web'));
    } catch (e) {
      setQuestion(text);
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.screen}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Title>Ask coach</Title>
              <Body muted>{focusId ? `About ${getExercise(focusId).name}` : 'About this workout'}</Body>
            </View>
            <Chip label="Close" onPress={onClose} />
          </View>
          <ScrollView ref={scroll} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
            {messages.length === 0 && (
              <>
                <Body muted>Ask about form, swaps, how a lift should feel, or what to do next. The coach sees your sets so far.</Body>
                <View style={styles.wrap}>
                  {suggestedQuestions(focusId).map((q) => (
                    <Chip key={q} label={q} onPress={() => send(q)} />
                  ))}
                </View>
              </>
            )}
            {messages.map((m, i) => (
              <View key={i} style={[styles.bubble, m.role === 'user' ? styles.mine : styles.theirs]}>
                <Text style={[styles.text, m.role === 'user' && { color: colors.onAccent }]} selectable>
                  {m.text}
                </Text>
              </View>
            ))}
            {busy && <Body muted>Coach is thinking…</Body>}
            {error && <ErrorText>{error}</ErrorText>}
          </ScrollView>
          <View style={styles.composer}>
            <Field
              accessibilityLabel="Your question for the coach"
              placeholder="Ask anything about this workout"
              value={question}
              onChangeText={setQuestion}
              multiline
              maxLength={500}
              style={{ flex: 1, maxHeight: 120, paddingTop: 12 }}
            />
            <View style={{ width: 88 }}>
              <Button label="Ask" busy={busy} disabled={!question.trim()} onPress={() => send(question)} />
            </View>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, paddingBottom: 8 },
  list: { padding: 16, gap: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  bubble: { borderRadius: 16, padding: 12, maxWidth: '88%' },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.accent },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.raised },
  text: { color: colors.text, fontSize: 16, lineHeight: 22 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 12, borderTopWidth: 1, borderTopColor: colors.line },
});
