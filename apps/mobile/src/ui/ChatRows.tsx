import { brights, ink, type ChatRow } from "@barpath/core";
import { useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Button } from "./Button";
import { ChangeCard } from "./ChangeCard";
import { ChatBlock } from "./ChatBlock";
import { ChatBubble } from "./ChatBubble";
import { ChatChips } from "./ChatChips";
import { CoachRow } from "./CoachRow";
import { TextButton } from "./TextButton";
import { Body } from "./Type";
import { TypingDots } from "./TypingDots";

interface Props {
  rows: readonly ChatRow[];
  onPick: (text: string) => void;
  onReply: (id: string) => void;
  onRetry: (id: string) => void;
  onRecover: () => void;
  onDecided: () => void;
  /** Where a change's card lies in the thread. */
  onPlace: (id: string, e: LayoutChangeEvent) => void;
  onLift: (id: string) => void;
  onSession: (planId: string, sessionId: string) => void;
}

/** The thread, row by row. */
export function ChatRows({ rows, onPick, onReply, onRetry, onRecover, onDecided, onPlace, onLift, onSession }: Props) {
  const { colors } = useTheme();
  return rows.map((r) => {
    switch (r.kind) {
      case "day":
        return (
          <Body key={r.key} style={[s.day, { color: colors.muted }]}>
            {r.label}
          </Body>
        );
      case "message":
        return <ChatBubble key={r.key} item={r.item} quote={r.quote} lead={r.lead} enter={r.enter} onReply={r.item.id.startsWith("local-") ? undefined : onReply} onRetry={r.retry ? onRetry : undefined} />;
      case "live":
        return (
          <CoachRow key={r.key} lead={r.lead} enter>
            <Body>{r.text}</Body>
          </CoachRow>
        );
      case "typing":
        return (
          <CoachRow key={r.key} lead={r.lead}>
            <TypingDots label={r.label} />
          </CoachRow>
        );
      case "question":
        return (
          <CoachRow key={r.key} lead={r.lead}>
            <Body style={s.question}>{r.item.content}</Body>
            <ChatChips label="Answers" texts={r.item.options ?? []} strong onPick={onPick} />
          </CoachRow>
        );
      case "block":
        return (
          <CoachRow key={r.key} lead={false} enter={r.enter}>
            <ChatBlock block={r.block} onLift={onLift} onSession={onSession} />
          </CoachRow>
        );
      case "change":
        return (
          <View key={r.key} onLayout={(e) => onPlace(r.change.id, e)}>
            <CoachRow lead={r.lead} enter={r.enter}>
              <ChangeCard change={r.change} onDone={onDecided} />
            </CoachRow>
          </View>
        );
      case "earlier":
        return <Earlier key={r.key} changes={r.changes} onDecided={onDecided} />;
      case "note":
        return (
          <CoachRow key={r.key} lead={false}>
            <View style={[s.note, { backgroundColor: colors.tint }]}>
              <Body style={s.noteText}>{r.text}</Body>
              {r.retry && <TextButton label="Retry" onPress={onRecover} />}
            </View>
          </CoachRow>
        );
      case "error":
        return (
          <CoachRow key={r.key} lead={false}>
            <View style={s.error}>
              <Body style={s.errorText}>{r.text}</Body>
              {r.retry && (
                <View style={s.retry}>
                  <Button label="Retry" onPress={onRecover} />
                </View>
              )}
            </View>
          </CoachRow>
        );
      case "replies":
        return (
          <CoachRow key={r.key} lead={false}>
            <ChatChips label="Suggested replies" texts={r.replies} onPick={onPick} />
          </CoachRow>
        );
    }
  });
}

/** Changes from before this chat, closed until asked for. */
function Earlier({ changes, onDecided }: { changes: Extract<ChatRow, { kind: "earlier" }>["changes"]; onDecided: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={s.earlier}>
      <View style={s.earlierButton}>
        <TextButton label={changes.length === 1 ? "1 earlier change" : `${changes.length} earlier changes`} expanded={open} onPress={() => setOpen(!open)} />
      </View>
      {open && changes.map((c) => <ChangeCard key={c.id} change={c} onDone={onDecided} />)}
    </View>
  );
}

const s = StyleSheet.create({
  day: { alignSelf: "center", marginTop: 14, marginBottom: 2, fontFamily: fonts.mono, fontSize: 12, lineHeight: 17 },
  question: { fontFamily: fonts.bodyBold, fontSize: 18, lineHeight: 25 },
  note: { flexDirection: "row", alignItems: "center", paddingLeft: 14, paddingRight: 4, borderRadius: 14 },
  noteText: { flex: 1, paddingVertical: 10, fontFamily: fonts.bodySemi },
  error: { gap: 12, padding: 14, borderWidth: 2, borderColor: ink.outline, borderRadius: 14, backgroundColor: brights.yellow },
  retry: { alignSelf: "flex-start" },
  errorText: { fontFamily: fonts.bodySemi, color: ink.onBright },
  earlier: { gap: 8 },
  earlierButton: { alignSelf: "center" },
});
