import { useEffect } from 'react';

interface Props {
  text: string;
  onDone: () => void;
}

/** Transient speech-bubble near a player's name/avatar. Auto-dismisses. */
export function EmoteBubble({ text, onDone }: Props) {
  useEffect(() => {
    const id = window.setTimeout(onDone, 2600);
    return () => window.clearTimeout(id);
  }, [onDone]);

  return (
    <div className="emote-bubble" role="status">
      {text}
    </div>
  );
}
