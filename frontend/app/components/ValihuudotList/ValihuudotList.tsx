import React, { useState, useEffect, useRef } from "react";
import ReactPaginate from "react-paginate";
import { useSearchParams } from "react-router";
import "./ValihuudotList.css";
import { governmentQueryFromParams } from "../../api";

type ValihuutoEntry = {
  date: string;
  valihuuto: string;
  ptk_num: string;
  // The speech this välihuuto interrupted, when the data pipeline managed
  // to link the two (null when it was shouted outside any speech).
  speech_id: number | null;
  speech_firstname: string | null;
  speech_lastname: string | null;
  speech_content: string | null;
  speech_date_formatted: string | null;
};

type ValihuudotListProps = {
  personId: string | number;
};

const ValihuudotList = ({ personId }: ValihuudotListProps) => {
  const [searchParams] = useSearchParams();
  const [valihuudot, setValihuudot] = useState<ValihuutoEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [pageCount, setPageCount] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(0);

  // The speech shown while hovering a row, positioned relative to the list
  const [hovered, setHovered] = useState<{ entry: ValihuutoEntry; top: number; left: number } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Closing is delayed briefly so the tooltip can be kept open by moving
  // the mouse onto it (e.g. to scroll a long speech)
  const closeTimer = useRef<number | undefined>(undefined);

  const cancelClose = () => window.clearTimeout(closeTimer.current);
  const scheduleClose = () => {
    cancelClose();
    closeTimer.current = window.setTimeout(() => setHovered(null), 200);
  };

  useEffect(() => cancelClose, []);

  const itemsPerPage = 10;

  // Reset currentPage when personId changes
  useEffect(() => {
    setCurrentPage(0);
  }, [personId]);

  useEffect(() => {
    const fetchValihuudot = async () => {
      setLoading(true);
      const baseURL = import.meta.env.VITE_BACKEND_API_URL;
      try {
        // Backend expects 1-based page
        const response = await fetch(
          `${baseURL}/api/valihuudot/${personId}/${currentPage + 1}${governmentQueryFromParams(searchParams)}`
        );
        const data = await response.json();
        setValihuudot(data.results || []);
        setPageCount(Math.ceil((data.total || 0) / itemsPerPage));
      } catch (err) {
        console.error("Failed to fetch valihuudot:", err);
        setValihuudot([]);
      }
      setLoading(false);
    };
    fetchValihuudot();
  }, [personId, currentPage, searchParams]);

  const handlePageClick = ({ selected }) => {
    setCurrentPage(selected);
  };

  const showSpeechTooltip = (entry: ValihuutoEntry, event: React.MouseEvent<HTMLTableRowElement>) => {
    if (!entry.speech_id || !containerRef.current) return;

    cancelClose();

    const containerRect = containerRef.current.getBoundingClientRect();
    const rowRect = event.currentTarget.getBoundingClientRect();

    setHovered({
      entry,
      top: rowRect.bottom - containerRect.top + 8,
      left: rowRect.left - containerRect.left + rowRect.width / 2
    });
  };

  return (

    <div className="valihuudot-container" ref={containerRef}>
      <table className="valihuudot-table">
        <thead>
          <tr>
            <th>Päiväys</th>
            <th>Välihuuto</th>
            <th>PTK</th>
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <>
              <tr className="centered-row">
                <td colSpan={3}>Loading...</td>
              </tr>
              {Array.from({ length: itemsPerPage - 1 }).map((_, idx) => (
                <tr key={`loading-empty-${idx}`}>
                  <td colSpan={3}>&nbsp;</td>
                </tr>
              ))}
            </>
          ) : (
            <>
              {valihuudot.map((entry, index) => (
                <tr
                  key={index}
                  onMouseEnter={(e) => showSpeechTooltip(entry, e)}
                  onMouseLeave={scheduleClose}
                  className={entry.speech_id ? "linked-row" : undefined}
                >
                  <td>{entry.date.split("T")[0]}</td>
                  <td>{entry.valihuuto}</td>
                  <td>{entry.ptk_num}</td>
                </tr>
              ))}
              {Array.from({ length: itemsPerPage - valihuudot.length }).map((_, idx) => (
                <tr key={`empty-${idx}`}>
                  <td colSpan={3}>&nbsp;</td>
                </tr>
              ))}
            </>
          )}
        </tbody>
      </table>

      {hovered && (
        <div
          className="speech-tooltip"
          onMouseEnter={cancelClose}
          onMouseLeave={scheduleClose}
          style={{
            top: `${hovered.top}px`,
            left: `${hovered.left}px`
          }}
        >
          <p className="speech-tooltip__title">Keskeytetty puheenvuoro</p>
          <p className="speech-tooltip__speaker">
            {hovered.entry.speech_firstname} {hovered.entry.speech_lastname}
            {" · "}
            {hovered.entry.speech_date_formatted}
          </p>
          <div className="speech-tooltip__content">
            {hovered.entry.speech_content}
          </div>
        </div>
      )}

      {pageCount > 1 && (
        <ReactPaginate
          previousLabel={"⬅"}
          nextLabel={"➡"}
          breakLabel={null}
          pageCount={pageCount}
          marginPagesDisplayed={1}
          pageRangeDisplayed={1}
          onPageChange={handlePageClick}
          breakClassName={"break-me"}
          containerClassName={"pagination"}
          activeClassName={"active"}
          pageLinkClassName="pagination-link"
          previousLinkClassName="pagination-link"
          nextLinkClassName="pagination-link"
          breakLinkClassName="pagination-link"
        />
      )}
    </div>
  );
};

export default ValihuudotList;
