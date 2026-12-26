import { drawnBlock, kg, kgHalf, trendWords, volumeRows, volumeTitle, type ChatBlock as Block, type DrawnBlock, type SessionBlock } from "@barpath/core";
import { memo, useMemo } from "react";
import { usePlans } from "../lib/plans";
import { Barbell, perSideText } from "./Barbell";
import { SessionLines } from "./SessionLines";
import { TrendChart } from "./TrendChart";
import "./change-card.css";
import "./chat-block.css";

/** A picture the coach put under its answer, drawn from the numbers saved with it. */
export const ChatBlock = memo(function ChatBlock({ block }: { block: Block }) {
  const drawn = drawnBlock(block);
  if (!drawn) return <p className="chat-block-text">{block.text}</p>;
  if (drawn.component === "session") return <Session block={drawn} />;
  return (
    <section className="chat-block">
      <p className="sr-only">{drawn.text}</p>
      <div aria-hidden="true">
        <Picture block={drawn} />
      </div>
      {drawn.component === "lift_trend" && (
        <a className="text-btn" href={`#/records/${drawn.exerciseId}`} aria-label={`${drawn.name} in Records`}>
          Open in Records
        </a>
      )}
    </section>
  );
});

function Picture({ block }: { block: Exclude<DrawnBlock, SessionBlock> }) {
  switch (block.component) {
    case "lift_trend": {
      const words = trendWords(block);
      return (
        <>
          <p className="change-kind">{words.label}</p>
          <h3>{block.name}</h3>
          <p className="block-number">
            <strong>
              {kgHalf(block.now)}
              <small>kg</small>
            </strong>
            {words.gain && <span className="block-gain">{words.gain}</span>}
            {words.change && <span>{words.change}</span>}
          </p>
          <Trend points={block.points} prDays={block.prDays} />
        </>
      );
    }
    case "bar_load":
      return (
        <>
          <Barbell perSide={block.perSide} label={block.text} />
          <h3>{block.name}</h3>
          <p className="block-number">
            <strong>
              {kg(block.weight)}
              <small>kg</small>
            </strong>
            <span>
              {block.sets !== null && `${block.sets} × `}
              {block.reps}
              {block.sets === null && (block.reps === 1 ? " rep" : " reps")}
            </span>
          </p>
          <p className="change-kind">
            {!block.exact && "≈ "}
            {perSideText(block.perSide)}
            {!block.exact && " (closest your plates make)"}
          </p>
        </>
      );
    case "volume":
      return (
        <>
          <h3>{volumeTitle(block)}</h3>
          <ul className="block-volume">
            {volumeRows(block).map((m) => (
              <li key={m.muscle}>
                <span>{m.label}</span>
                <span className="volume-track">
                  <i style={{ left: `${m.from}%`, right: `${100 - m.to}%` }} />
                  <b className={m.state} style={{ width: `${m.done}%` }} />
                </span>
                <span>
                  <strong>{m.sets}</strong>
                  <small> of {m.min}–{m.max}</small>
                </span>
              </li>
            ))}
          </ul>
          <p className="block-key">
            <i /> the range that works{block.none.length > 0 && <>. No sets: {block.none.join(", ").toLowerCase()}</>}
          </p>
        </>
      );
  }
}

function Trend({ points, prDays }: { points: { day: string; value: number }[]; prDays: string[] }) {
  const prs = useMemo(() => new Set(prDays), [prDays]);
  return (
    <div className="chart">
      <TrendChart points={points} prDays={prs} />
      {prs.size > 0 && <p className="chart-key">orange = new PR</p>}
    </div>
  );
}

function Session({ block }: { block: SessionBlock }) {
  // The chat is older than the plan can be by now.
  const there = usePlans().some((p) => p.id === block.planId && p.sessions.some((s) => s.id === block.sessionId));
  return (
    <section className="chat-block" aria-label={`Session ${block.name}`}>
      <p className="change-kind">{block.plan}</p>
      <h3>{block.name}</h3>
      <SessionLines exercises={block.exercises} note={block.weightNote} />
      {there && (
        <a className="text-btn" href={`#/plans/${block.planId}/${block.sessionId}${block.week === null ? "" : `?week=${block.week}`}`}>
          Open the session
        </a>
      )}
    </section>
  );
}
