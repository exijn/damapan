import { useEffect, useRef } from 'react';

interface Props {
  text: string;
  onDone: () => void;
}

/** Transient speech-bubble near a player's name/avatar. Auto-dismisses. */
export function EmoteBubble({ text, onDone }: Props) {
  const doneRef = useRef(onDone);
  useEffect(() => {doneRef.current = onDone;}, [onDone]);
  useEffect(() => {
    const id = window.setTimeout(() => doneRef.current(), 2600);
    return () => window.clearTimeout(id);
  }, []);

  return (
    <div className="emote-bubble" role="status">
      {text}
    </div>
  );
}
