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

// Sequential color scale for the heatmap: near-white -> deep green.
// Interpolates the three stops by t in [0, 1].
const COLOR_STOPS = ["#f4f6f3", "#8cbfa9", "#0b4f38"];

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
  const [mode, setMode] = useState<"total" | "per-speech">("total");

  const { cells, shouterParties, targetParties, max } = useMemo(() => {
    const speechesByParty = new Map(
      speeches.map((p) => [p.party, Number(p.total_speeches) || 0])
    );

    // In per-speech mode each cell is divided by the interrupted party's
    // total speeches, so smaller parties are comparable.
    const value = (pair: PartyPair) =>
      mode === "total"
        ? pair.count
        : pair.count / (speechesByParty.get(pair.target_party) || 1);

    const shouterTotals = new Map<string, number>();
    const targetTotals = new Map<string, number>();
    for (const pair of pairs) {
      shouterTotals.set(
        pair.shouter_party,
        (shouterTotals.get(pair.shouter_party) || 0) + value(pair)
      );
      targetTotals.set(
        pair.target_party,
        (targetTotals.get(pair.target_party) || 0) + value(pair)
      );
    }

    // Both axes ordered by total interjections, most active first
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
      rate: speechesByParty.get(pair.target_party)
        ? pair.count / (speechesByParty.get(pair.target_party) || 1)
        : 0,
      display: value(pair),
    }));
    const max = cells.reduce((m, cell) => Math.max(m, cell.display), 0);

    return { cells, shouterParties, targetParties, max, speechesByParty };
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
            if (mode === "total") {
              return ` ${cell.v} välihuutoa (${cell.rate.toFixed(2)} / puheenvuoro)`;
            }
            return ` ${cell.rate.toFixed(2)} välihuutoa / puheenvuoro (yhteensä ${cell.v})`;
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
        title: { display: true, text: "Keskeytetyn puheenvuoron pitäjä" },
      },
      y: {
        type: "category",
        labels: shouterParties,
        offset: true,
        grid: { display: false },
        title: { display: true, text: "Välihuutaja" },
      },
    },
  };

  return (
    <div className="party-matrix-container">
      <div className="party-matrix-header">
        <h2 className="party-matrix-title">Kuka huutaa kenen puheenvuorojen yli?</h2>

        <button
          className="party-matrix-toggle"
          onClick={() => setMode((prev) => (prev === "total" ? "per-speech" : "total"))}
        >
          {mode === "total"
            ? "Näytä välihuudot / puheenvuoro"
            : "Näytä välihuudot yhteensä"}
        </button>
      </div>

      <p className="party-matrix-hint">
        Rivi = välihuutajan puolue, sarake = keskeytetyn puheenvuoron pitäjän
        puolue. Tummempi sävy tarkoittaa enemmän välihuutoja.{" "}
        {mode === "per-speech" &&
          "Arvot ovat välihuudot suhteessa puolueen pitämiin puheenvuoroihin, joten myös pienet puolueet ovat vertailukelpoisia."}
      </p>

      <div className="party-matrix-canvas">
        <Chart type="matrix" data={data} options={options} />
      </div>
    </div>
  );
}
