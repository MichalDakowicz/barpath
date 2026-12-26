/** The exercises of a session with their sets, one line each. */
export function SessionLines({ exercises, note }: { exercises: readonly { name: string; sets: string }[]; note: string | null }) {
  return (
    <>
      <ul className="session-lines">
        {exercises.map((e, i) => (
          <li key={i}>
            <strong>{e.name}</strong> <span>{e.sets}</span>
          </li>
        ))}
      </ul>
      {note && <p className="session-note">{note}</p>}
    </>
  );
}
