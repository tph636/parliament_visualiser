import React, { useMemo, useRef, useState } from "react";
import { arc as d3arc } from "d3-shape";
import { ribbon as d3ribbon } from "d3-chord";

import "./PartyValihuutoChord.css";
import type { Party, PartyPair } from "../../types/Party";

const TAU = Math.PI * 2;

// Full names shown in the legend and tooltips (same abbreviations as the seating plan)
const PARTY_NAMES: Record<string, string> = {
  vas: "Vasemmistoliitto",
  sd: "Sosiaalidemokraattinen puolue",
  vihr: "Vihreä liitto",
  kesk: "Keskusta",
  r: "Ruotsalainen kansanpuolue",
  kd: "Kristillisdemokraatit",
  kok: "Kansallinen kokoomus",
  ps: "Perussuomalaiset",
  liik: "Liike Nyt",
  tv: "Eduskuntaryhmä Timo Vornanen",
  vkk: "Valta kuuluu kansalle",
};

function partyName(party: string): string {
  return PARTY_NAMES[party] || party;
}

type Flow = {
  shouter: string;
  shouterColor: string;
  target: string;
  targetColor: string;
  count: number;
  value: number; // count in "total" mode, count / target's speeches otherwise
};

type HoveredFlow = Flow & { x: number; y: number };

type PartyValihuutoChordProps = {
  pairs: PartyPair[];
  speeches: Party[];
};

// A chord diagram of the party-to-party interjections: each ribbon runs from
// the interjecting party's arc (outer half) to the interrupted party's arc
// (inner half), its thickness proportional to the flow.
export default function PartyValihuutoChord({
  pairs,
  speeches
}: PartyValihuutoChordProps): React.ReactElement {
  const [mode, setMode] = useState<"total" | "per-speech">("total");
  const [hovered, setHovered] = useState<HoveredFlow | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const SIZE = 660;
  const CENTER = SIZE / 2;
  const OUTER_RADIUS = CENTER - 70;
  const INNER_RADIUS = OUTER_RADIUS - 26;

  const layout = useMemo(() => {
    const speechesByParty = new Map(
      speeches.map((p) => [p.party, Number(p.total_speeches) || 0])
    );

    const flows: Flow[] = pairs
      .map((pair) => ({
        shouter: pair.shouter_party,
        shouterColor: pair.shouter_party_color,
        target: pair.target_party,
        targetColor: pair.target_party_color,
        count: pair.count,
        value:
          mode === "total"
            ? pair.count
            : pair.count / (speechesByParty.get(pair.target_party) || 1)
      }))
      .filter((flow) => flow.value > 0);

    const outTotals = new Map<string, number>();
    const inTotals = new Map<string, number>();
    for (const flow of flows) {
      outTotals.set(flow.shouter, (outTotals.get(flow.shouter) || 0) + flow.value);
      inTotals.set(flow.target, (inTotals.get(flow.target) || 0) + flow.value);
    }

    // Parties ordered by how much they interject and get interjected
    const parties = [...new Set([...outTotals.keys(), ...inTotals.keys()])].sort(
      (a, b) =>
        (inTotals.get(b) || 0) + (outTotals.get(b) || 0) -
        ((inTotals.get(a) || 0) + (outTotals.get(a) || 0))
    );

    const grandTotal = parties.reduce(
      (sum, p) => sum + (inTotals.get(p) || 0) + (outTotals.get(p) || 0),
      0
    );
    if (grandTotal === 0) {
      return { parties: [], ribbons: [] as (Flow & { path: string })[], speechesByParty };
    }

    const PAD = 0.03; // gap between party arcs, in radians
    const valueToAngle = (TAU - parties.length * PAD) / grandTotal;

    // Each party's arc: incoming flows first, then outgoing flows
    let angle = -Math.PI / 2;
    const partyArcs = new Map<
      string,
      { start: number; end: number; inCursor: number; outStart: number; outCursor: number; mid: number }
    >();
    for (const party of parties) {
      const inTotal = inTotals.get(party) || 0;
      const outTotal = outTotals.get(party) || 0;
      const start = angle;
      const width = (inTotal + outTotal) * valueToAngle;
      partyArcs.set(party, {
        start,
        end: start + width,
        inCursor: start,
        outStart: start + inTotal * valueToAngle,
        outCursor: start + inTotal * valueToAngle,
        mid: start + width / 2
      });
      angle = start + width + PAD;
    }

    // Directed ribbons: thick ends on both the shouter's and the target's arc
    const ribbonGen = d3ribbon()
      .sourceRadius(() => OUTER_RADIUS)
      .targetRadius(() => OUTER_RADIUS);
    const arcGen = d3arc();

    const ribbons = flows.map((flow) => {
      const sourceArc = partyArcs.get(flow.shouter)!;
      const targetArc = partyArcs.get(flow.target)!;
      const source = {
        startAngle: sourceArc.outCursor,
        endAngle: sourceArc.outCursor + flow.value * valueToAngle
      };
      sourceArc.outCursor += flow.value * valueToAngle;
      const target = {
        startAngle: targetArc.inCursor,
        endAngle: targetArc.inCursor + flow.value * valueToAngle
      };
      targetArc.inCursor += flow.value * valueToAngle;

      const path = ribbonGen({ source, target } as never) || "";
      return { ...flow, path };
    });

    const arcs = parties.map((party) => {
      const a = partyArcs.get(party)!;
      return {
        party,
        path: arcGen({ innerRadius: INNER_RADIUS, outerRadius: OUTER_RADIUS, startAngle: a.start, endAngle: a.end }) || "",
        mid: a.mid
      };
    });

    return { parties: arcs, ribbons, speechesByParty };
  }, [pairs, speeches, mode]);

  const onRibbonHover = (flow: Flow, event: React.MouseEvent<SVGPathElement>) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    setHovered({
      ...flow,
      x: event.clientX - rect.left,
      y: event.clientY - rect.top
    });
  };

  const speechCount = hovered ? layout.speechesByParty.get(hovered.target) || 0 : 0;

  return (
    <div className="party-chord-container" ref={containerRef}>
      <div className="party-chord-header">
        <h2 className="party-chord-title">Kuka huutaa kenen puheenvuorojen yli?</h2>
        <div className="party-chord-toggle">
          <button
            className={mode === "total" ? "active" : ""}
            onClick={() => setMode("total")}
          >
            Yhteensä
          </button>
          <button
            className={mode === "per-speech" ? "active" : ""}
            onClick={() => setMode("per-speech")}
          >
            Per puheenvuoro
          </button>
        </div>
      </div>

      {layout.parties.length === 0 ? (
        <p className="party-chord-hint">
          Tälle hallitukselle ei ole vielä linkitettyjä välihuutoja.
        </p>
      ) : (
        <>
          <p className="party-chord-hint">
            Kaari on puolue, nauha kulkee huutajasta keskeytetyn puheenvuoron
            pitäjään. {mode === "total"
              ? "Nauhan paksuus on välihuutojen määrä."
              : "Nauhan paksuus on välihuudot suhteessa puolueen pitämiin puheenvuoroihin, joten myös pienet puolueet ovat vertailukelpoisia."}
          </p>

          <svg
            viewBox={`0 0 ${SIZE} ${SIZE}`}
            className="party-chord-svg"
            role="img"
          >
            <g transform={`translate(${CENTER}, ${CENTER})`}>
              {layout.ribbons.map((ribbon, index) => (
                <path
                  key={index}
                  d={ribbon.path}
                  fill={ribbon.shouterColor}
                  className={`chord-ribbon${hovered && hovered !== ribbon ? " chord-ribbon--dimmed" : ""}${hovered === ribbon ? " chord-ribbon--active" : ""}`}
                  onMouseMove={(e) => onRibbonHover(ribbon, e)}
                  onMouseLeave={() => setHovered(null)}
                />
              ))}

              {layout.parties.map((partyArc) => (
                <path
                  key={partyArc.party}
                  d={partyArc.path}
                  fill={partyColor(pairs, partyArc.party)}
                  className="chord-arc"
                />
              ))}

              {layout.parties.map((partyArc) => {
                const radius = OUTER_RADIUS + 14;
                const x = radius * Math.cos(partyArc.mid);
                const y = radius * Math.sin(partyArc.mid);
                return (
                  <text
                    key={partyArc.party}
                    x={x}
                    y={y}
                    className="chord-label"
                    textAnchor={Math.cos(partyArc.mid) >= 0 ? "start" : "end"}
                    dominantBaseline="middle"
                  >
                    {partyArc.party}
                  </text>
                );
              })}
            </g>
          </svg>

          {hovered && (
            <div
              className="chord-tooltip"
              style={{ top: `${hovered.y + 14}px`, left: `${hovered.x + 14}px` }}
            >
              <p className="chord-tooltip__parties">
                {partyName(hovered.shouter)} → {partyName(hovered.target)}
              </p>
              <p>
                {hovered.count} välihuutoa
                {speechCount > 0 &&
                  ` · ${(hovered.count / speechCount).toFixed(2)} / puheenvuoro`}
              </p>
            </div>
          )}

          <ul className="party-chord-legend">
            {layout.parties.map((partyArc) => (
              <li key={partyArc.party}>
                <span
                  className="party-chord-legend__chip"
                  style={{ backgroundColor: partyColor(pairs, partyArc.party) }}
                />
                {partyName(partyArc.party)}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

// The pairs carry the current party colors; look the shouter color up by party
function partyColor(pairs: PartyPair[], party: string): string {
  const pair = pairs.find(
    (p) => p.shouter_party === party || p.target_party === party
  );
  return pair?.shouter_party === party
    ? pair.shouter_party_color
    : pair?.target_party_color || "#756f66";
}
