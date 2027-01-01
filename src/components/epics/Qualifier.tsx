/** The few words that tell an entity from its namesakes (names.qualifier), after its name and inside its link. Nothing for an entity without one. */
export default function Qualifier({ text }: { text: string | undefined }) {
  return text ? <span className="qualifier">{text}</span> : null;
}
