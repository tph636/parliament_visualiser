import React, { useMemo } from "react";
import { Chart } from "react-chartjs-2";
import {
  Chart as ChartJS,
  CategoryScale,
  Tooltip,
} from "chart.js";
import { MatrixController, MatrixElement } from "chartjs-chart-matrix";

import "./PartyValihuutoMatrix.css";
import type { PartyPair } from "../../types/Party";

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
};

function partyName(party: string): string {
  return PARTY_NAMES[party] || party;
}

// Hex color -> rgba with the given opacity
function withAlpha(hex: string, alpha: number): string {
  const value = hex.replace("#", "");
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

type PartyValihuutoMatrixProps = {
  pairs: PartyPair[];
};

export default function PartyValihuutoMatrix({
  pairs
}: PartyValihuutoMatrixProps): React.ReactElement {
  const { cells, shouterParties, targetParties, max } = useMemo(() => {
    // Both axes ordered by total interjections, most active first
    const shouterTotals = new Map<string, { total: number; color: string }>();
    const targetTotals = new Map<string, number>();
    for (const pair of pairs) {
      const shouter = shouterTotals.get(pair.shouter_party) || { total: 0, color: pair.shouter_party_color };
      shouter.total += pair.count;
      shouterTotals.set(pair.shouter_party, shouter);
      targetTotals.set(pair.target_party, (targetTotals.get(pair.target_party) || 0) + pair.count);
    }

    const shouterParties = [...shouterTotals.entries()]
      .sort((a, b) => b[1].total - a[1].total)
      .map(([party]) => party);
    const targetParties = [...targetTotals.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([party]) => party);

    const cells = pairs.map((pair) => ({
      x: pair.target_party,
      y: pair.shouter_party,
      v: pair.count,
      color: pair.shouter_party_color,
    }));
    const max = pairs.reduce((m, pair) => Math.max(m, pair.count), 0);

    return { cells, shouterParties, targetParties, max };
  }, [pairs]);

  const data = {
    labels: shouterParties,
    datasets: [
      {
        label: "Välihuudot",
        data: cells,
        backgroundColor: (ctx) => {
          const cell = ctx.raw as { v: number; color: string } | undefined;
          if (!cell) return "transparent";
          // Intensity scales with the count; the shouter's party color
          const alpha = max > 0 ? 0.1 + 0.9 * (cell.v / max) : 0;
          return withAlpha(cell.color, alpha);
        },
        borderColor: (ctx) => {
          const cell = ctx.raw as { color: string } | undefined;
          return cell ? withAlpha(cell.color, 0.9) : "transparent";
        },
        borderWidth: 1,
        width: (ctx) => (ctx.chart.chartArea || { width: 0 }).width / targetParties.length - 3,
        height: (ctx) => (ctx.chart.chartArea || { height: 0 }).height / shouterParties.length - 3,
      },
    ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          title: (items) => {
            const item = items[0];
            return `${partyName(item.dataset.data[item.dataIndex].y)} → ${partyName(item.raw.x)}`;
          },
          label: (item) => ` ${item.raw.v} välihuutoa`,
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
    <div className="party-valihuuto-matrix-container">
      <h2 className="party-valihuuto-matrix-title">
        Kuka huutaa kenen puheenvuorojen yli?
      </h2>
      <p className="party-valihuuto-matrix-hint">
        Rivi = välihuutajan puolue, sarake = keskeytetyn puheenvuoron pitäjän
        puolue. Tummempi sävy tarkoittaa enemmän välihuutoja.
      </p>
      <div className="party-valihuuto-matrix-canvas">
        <Chart type="matrix" data={data} options={options} />
      </div>
    </div>
  );
}
