import React, { useState, useEffect } from "react";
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

// ISO date (YYYY-MM-DD) -> DD.MM.YYYY
const formatDate = (iso: string): string => {
  const [year, month, day] = iso.split("T")[0].split("-");
  return `${day}.${month}.${year}`;
};

const ValihuudotList = ({ personId }: ValihuudotListProps) => {
  const [searchParams] = useSearchParams();
  const [valihuudot, setValihuudot] = useState<ValihuutoEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [pageCount, setPageCount] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(0);

  // The speech opened by clicking a linked row
  const [selected, setSelected] = useState<ValihuutoEntry | null>(null);

  const itemsPerPage = 10;

  // Reset currentPage when personId changes
  useEffect(() => {
    setCurrentPage(0);
    setSelected(null);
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
    setSelected(null);
    setCurrentPage(selected);
  };

  const toggleSpeech = (entry: ValihuutoEntry) => {
    if (!entry.speech_id) return;
    setSelected((current) => (current === entry ? null : entry));
  };

  return (

    <div className="valihuudot-container">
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
                  onClick={() => toggleSpeech(entry)}
                  className={
                    entry.speech_id
                      ? selected === entry
                        ? "linked-row selected-row"
                        : "linked-row"
                      : undefined
                  }
                  aria-expanded={selected === entry}
                >
                  <td>{formatDate(entry.date)}</td>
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

      {selected && (
        <div className="speech-panel">
          <div className="speech-panel__header">
            <div>
              <p className="speech-panel__speaker">
                {selected.speech_firstname} {selected.speech_lastname}
                {" · "}
                {selected.speech_date_formatted}
              </p>
            </div>
            <button
              type="button"
              className="speech-panel__close"
              onClick={() => setSelected(null)}
              aria-label="Sulje puheenvuoro"
            >
              ✕
            </button>
          </div>
          <div className="speech-panel__content">
            {selected.speech_content}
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
