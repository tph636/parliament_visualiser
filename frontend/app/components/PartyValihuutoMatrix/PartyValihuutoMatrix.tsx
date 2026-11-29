import React, { useMemo, useState } from "react";
import { Chart } from "react-chartjs-2";
import {
  Chart as ChartJS,
  CategoryScale,
  Tooltip,
} from "chart.js";
import { MatrixController, MatrixElement } from "chartjs-chart-matrix";

import "./PartyValihuutoMatrix.css";
import type { Party, PartyPair } from "../../types/Party";

ChartJS.register(CategoryScale, Tooltip, MatrixController, MatrixElement);

// Full names shown in tooltips (same abbreviations as the seating plan)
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

// Sequential color scale for the heatmap: near-white -> deep terracotta.
// Interpolates the three stops by t in [0, 1].
const COLOR_STOPS = ["#f7f3ee", "#dca765", "#8a3d20"];

function heatColor(t: number): string {
  const stops = COLOR_STOPS.map((hex) => ({
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16),
  }));
  const scaled = Math.min(Math.max(t, 0), 1) * (stops.length - 1);
  const i = Math.min(Math.floor(scaled), stops.length - 2);
  const f = scaled - i;
  const mix = (key: "r" | "g" | "b") =>
    Math.round(stops[i][key] + (stops[i + 1][key] - stops[i][key]) * f);
  return `rgb(${mix("r")}, ${mix("g")}, ${mix("b")})`;
}

type PartyValihuutoMatrixProps = {
  pairs: PartyPair[];
  speeches: Party[];
};

export default function PartyValihuutoMatrix({
  pairs,
  speeches
}: PartyValihuutoMatrixProps): React.ReactElement {
  const [mode, setMode] = useState<"total" | "per-member" | "rate">("total");

  const { cells, shouterParties, targetParties, max } = useMemo(() => {
    const membersByParty = new Map(
      speeches.map((p) => [p.party, Number(p.member_count) || 0])
    );
    const speechesByParty = new Map(
      speeches.map((p) => [p.party, Number(p.total_speeches) || 0])
    );

    // The display value decides the color intensity:
    // - total: raw counts
    // - per-member: divided by the shouter party's member count
    // - rate: exposure-adjusted — divided by the shouter's members AND the
    //   target's speeches, i.e. interjections per member per speech, so
    //   neither party size affects the comparison
    const value = (pair: PartyPair) => {
      if (mode === "per-member") {
        return pair.count / (membersByParty.get(pair.shouter_party) || 1);
      }
      if (mode === "rate") {
        return (
          pair.count /
          ((membersByParty.get(pair.shouter_party) || 1) *
            (speechesByParty.get(pair.target_party) || 1))
        );
      }
      return pair.count;
    };

    // Both axes ordered by total interjections, most active first. Ranked
    // by raw counts regardless of mode, so parties stay in place when the
    // user switches modes.
    const shouterTotals = new Map<string, number>();
    const targetTotals = new Map<string, number>();
    for (const pair of pairs) {
      shouterTotals.set(
        pair.shouter_party,
        (shouterTotals.get(pair.shouter_party) || 0) + pair.count
      );
      targetTotals.set(
        pair.target_party,
        (targetTotals.get(pair.target_party) || 0) + pair.count
      );
    }
    const shouterParties = [...shouterTotals.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([party]) => party);
    const targetParties = [...targetTotals.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([party]) => party);

    const cells = pairs.map((pair) => ({
      x: pair.target_party,
      y: pair.shouter_party,
      v: pair.count,
      perMember: membersByParty.get(pair.shouter_party)
        ? pair.count / (membersByParty.get(pair.shouter_party) || 1)
        : 0,
      rate:
        pair.count /
        ((membersByParty.get(pair.shouter_party) || 1) *
          (speechesByParty.get(pair.target_party) || 1)),
      display: value(pair),
    }));
    const max = cells.reduce((m, cell) => Math.max(m, cell.display), 0);

    return { cells, shouterParties, targetParties, max };
  }, [pairs, speeches, mode]);

  const data = {
    labels: shouterParties,
    datasets: [
      {
        label: "Välihuudot",
        data: cells,
        backgroundColor: (ctx) => {
          const cell = ctx.raw as { display: number } | undefined;
          if (!cell) return "transparent";
          return heatColor(max > 0 ? cell.display / max : 0);
        },
        borderColor: "white",
        borderWidth: 1,
        width: (ctx) => (ctx.chart.chartArea || { width: 0 }).width / targetParties.length - 3,
        height: (ctx) => (ctx.chart.chartArea || { height: 0 }).height / shouterParties.length - 3,
      },
    ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          title: (items) => {
            const cell = items[0].raw;
            return `${partyName(cell.y)} → ${partyName(cell.x)}`;
          },
          label: (item) => {
            const cell = item.raw;
            return ` ${cell.v} välihuutoa · ${cell.perMember.toFixed(1)} jäsentä kohden · ${(cell.rate * 1000).toFixed(1)} / 1000 jäsentä ja puheenvuoroa kohden`;
          },
        },
      },
    },
    scales: {
      x: {
        type: "category",
        labels: targetParties,
        labelsDisplayMode: "grid",
        grid: { display: false },
        ticks: { font: { size: 14 } },
        title: { display: true, text: "Puheenvuoron pitäjä", font: { size: 14 } },
      },
      y: {
        type: "category",
        labels: shouterParties,
        offset: true,
        grid: { display: false },
        ticks: { font: { size: 14 } },
        title: { display: true, text: "Välihuutaja", font: { size: 14 } },
      },
    },
  };

  return (
    <div className="party-matrix-container">
      <h2 className="party-matrix-title">Kuka huutaa kenen puheenvuorojen yli?</h2>

      <div className="party-matrix-toggle" role="group" aria-label="Näytettävä arvo">
        {(
          [
            ["total", "Yhteensä", "Välihuutojen kokonaismäärä"],
            ["per-member", "Jäsentä kohden", "Välihuudot jaettuna huutajapuolueen jäsenten määrällä"],
            [
              "rate",
              "Jäsentä ja puheenvuoroa kohden",
              "Välihuudot jaettuna sekä huutajapuolueen jäsenten määrällä että keskeytetyn puolueen puheenvuorojen määrällä",
            ],
          ] as const
        ).map(([value, label, explanation]) => (
          <button
            key={value}
            title={explanation}
            className={mode === value ? "active" : ""}
            onClick={() => setMode(value)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="party-matrix-canvas">
        <Chart type="matrix" data={data} options={options} />
      </div>
    </div>
  );
}
