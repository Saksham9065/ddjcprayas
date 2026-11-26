/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import React, { useState, useEffect, useCallback, useRef, useLayoutEffect } from "react";
import { useApp } from "@/context/AppContext";

export interface ColumnDef {
  key: string;
  label: string;
  width?: string;
  render?: (item: Record<string, unknown>) => React.ReactNode;
}

export interface StatDef {
  label: string;
  value: number;
  color: string;
}

export interface FilterDef {
  label: string;
  key: string;
  options: { label: string; value: string }[];
}

export interface RowData {
  id: string;
  status?: string;
  [key: string]: unknown;
}

export default function AdminPageShell({
  title,
  description,
  apiEndpoint,
  columns,
  stats,
  filters = [],
  extraActions,
  statusOptions,
  onStatusUpdate,
  baseUrlParams = {},
  detailEndpoint,
  detailFields,
  renderDetailExtra,
}: {
  title: string;
  description: string;
  apiEndpoint: string;
  columns: ColumnDef[];
  stats?: StatDef[];
  filters?: FilterDef[];
  extraActions?: React.ReactNode;
  statusOptions?: { label: string; value: string }[];
  onStatusUpdate?: (id: string, status: string) => Promise<void>;
  baseUrlParams?: Record<string, string>;
  detailEndpoint?: (id: string) => string;
  detailFields?: Array<{ key: string; label: string }>;
  renderDetailExtra?: (item: RowData) => React.ReactNode;
}) {
  const { language } = useApp();
  const [data, setData] = useState<RowData[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterValues, setFilterValues] = useState<Record<string, string>>({});
  const [detailItem, setDetailItem] = useState<RowData | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const limit = 10;

  const baseUrlParamsRef = useRef(baseUrlParams);
  useLayoutEffect(() => {
    baseUrlParamsRef.current = baseUrlParams;
  }, [baseUrlParams]);

  const buildQueryParams = useCallback(() => {
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("limit", String(limit));
    if (search) params.set("search", search);
    for (const [key, value] of Object.entries(baseUrlParamsRef.current)) {
      if (value) params.set(key, value);
    }
    for (const [key, value] of Object.entries(filterValues)) {
      if (value) params.set(key, value);
    }
    return params.toString();
  }, [page, search, filterValues]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${apiEndpoint}?${buildQueryParams()}`);
      if (!res.ok) throw new Error("Failed to fetch data");
      const json = await res.json();
      setData(json.data || []);
      setTotal(json.total || 0);
      setTotalPages(json.totalPages || 1);
    } catch (error) {
      console.error("Fetch error:", error);
    } finally {
      setLoading(false);
    }
  }, [apiEndpoint, buildQueryParams]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const fetchDetail = async (id: string) => {
    const ep = detailEndpoint;
    if (!ep) return;
    try {
      const res = await fetch(ep(id));
      if (!res.ok) throw new Error("Failed to fetch detail");
      const json = await res.json();
      setDetailItem(json);
    } catch (error) {
      console.error("Detail fetch error:", error);
    }
  };

  const handleViewDetail = async (item: RowData) => {
    setDetailItem(item);

    if (detailEndpoint) {
      await fetchDetail(item.id);
    }
  };

  const handleSearchChange = (val: string) => {
    setSearch(val);
    setPage(1);
  };

  const handleFilterChange = (key: string, value: string) => {
    setFilterValues((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  };

  const handleStatusChange = async (id: string, newStatus: string) => {
    if (!onStatusUpdate) return;

    try {
      await onStatusUpdate(id, newStatus);

      setData((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, status: newStatus } : item
        )
      );
    } catch (error) {
      console.error("Status update error:", error);
      window.alert("Failed to update status. Please try again.");
    }
  };

  const handleDelete = async () => {
    if (!deletingId || isDeleting) return;

    const idToDelete = deletingId;
    setIsDeleting(true);

    try {
      const res = await fetch(apiEndpoint, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: idToDelete }),
      });

      if (!res.ok) {
        throw new Error(`Failed to delete (${res.status})`);
      }

      setData((prev) => prev.filter((item) => item.id !== idToDelete));
      setDeletingId(null);
    } catch (error) {
      console.error("Delete error:", error);
      window.alert("Failed to delete this record. Please try again.");
    } finally {
      setIsDeleting(false);
    }
  };

  const exportExcel = async () => {
    try {
      const params = new URLSearchParams();
      params.set("limit", "50");

      if (search) params.set("search", search);

      for (const [key, value] of Object.entries(baseUrlParamsRef.current)) {
        if (value) params.set(key, value);
      }

      for (const [key, value] of Object.entries(filterValues)) {
        if (value) params.set(key, value);
      }

      const allData: RowData[] = [];
      let pageNumber = 1;

      while (true) {
        params.set("page", String(pageNumber));

        const res = await fetch(`${apiEndpoint}?${params.toString()}`, {
          cache: "no-store",
        });

        if (!res.ok) {
          throw new Error(`Failed to fetch export page ${pageNumber}`);
        }

        const json = await res.json();
        const pageData: RowData[] = Array.isArray(json.data)
          ? json.data
          : [];

        allData.push(...pageData);

        if (pageData.length < 50) break;

        pageNumber += 1;
      }

      if (!allData.length) {
        console.warn("No data available for export");
        return;
      }

      const escapeCsv = (value: unknown) => {
        let text = String(value ?? "");

        // Prevent spreadsheet formula injection
        if (/^[\u0000-\u0020]*[=+\-@]/.test(text)) {
          text = `'${text}`;
        }

        return `"${text.replace(/"/g, '""')}"`;
      };

      const headers = columns.map((col) => escapeCsv(col.label));

      const rows = allData.map((item) =>
        columns.map((col) => escapeCsv(item[col.key]))
      );

      const csv = [
        headers.join(","),
        ...rows.map((row) => row.join(",")),
      ].join("\r\n");

      const blob = new Blob(["\uFEFF", csv], {
        type: "text/csv;charset=utf-8;",
      });

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");

      const safeTitle =
        title.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "") ||
        "export";

      link.href = url;
      link.download = `${safeTitle}-${new Date()
        .toISOString()
        .split("T")[0]}.csv`;

      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      console.error("CSV export error:", error);
      window.alert("CSV export failed. Please try again.");
    }
  };

  return (
    <div className="bg-slate-50 min-h-screen py-4 md:py-8 lg:py-10 px-3 md:px-4 lg:px-6">
      <div className="container mx-auto max-w-7xl">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-4 md:mb-6 lg:mb-8 bg-white p-4 md:p-6 rounded-2xl md:rounded-3xl border border-slate-200 shadow-sm">
          <div>
            <h1 className="text-lg md:text-xl lg:text-2xl font-black text-navy tracking-tight">{title}</h1>
            <p className="text-[10px] md:text-xs text-slate-500 mt-1">{description}</p>
          </div>
          <div className="flex items-center gap-2 md:gap-3 mt-3 sm:mt-0">
            {extraActions}
            <button
              type="button"
              onClick={exportExcel}
              className="px-3 py-1.5 md:px-4 md:py-2 bg-slate-800 text-white rounded-lg md:rounded-xl text-[10px] md:text-xs font-bold hover:bg-slate-700 transition-colors"
            >
              {language === "en" ? "Export" : "निर्यात"}
            </button>
          </div>
        </div>

        {stats && stats.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-6 mb-8">
            {stats.map((stat, idx) => (
              <div key={idx} className="bg-white p-4 md:p-6 rounded-2xl md:rounded-3xl border border-slate-200 shadow-sm">
                <div className="flex items-center gap-2 md:gap-3">
                  <div className={`w-9 h-9 md:w-10 md:h-10 rounded-lg md:rounded-xl flex items-center justify-center ${stat.color}`}>
                    <span className="text-base md:text-lg font-black text-white">{stat.value}</span>
                  </div>
                  <div>
                    <p className="text-[8px] md:text-[10px] uppercase font-bold tracking-wider text-slate-500">{stat.label}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="bg-white rounded-2xl md:rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 md:p-6 lg:p-8 border-b border-slate-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 md:gap-4">
            <div className="flex items-center gap-3 w-full sm:w-auto">
              <input
                type="text"
                value={search}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder={language === "en" ? `Search ${title}...` : `खोजें ${title}...`}
                className="px-3 py-2 md:px-4 md:py-2.5 rounded-lg md:rounded-xl border border-slate-200 text-xs md:text-sm focus:outline-none focus:border-[#000000] w-full sm:w-56 md:w-64"
              />
            </div>
            <div className="flex items-center gap-2 md:gap-3 flex-wrap">
              {filters.map((filter) => (
                <select
                  key={filter.key}
                  value={filterValues[filter.key] || ""}
                  onChange={(e) => handleFilterChange(filter.key, e.target.value)}
                  className="px-3 py-2 md:px-4 md:py-2.5 rounded-lg md:rounded-xl border border-slate-200 text-xs md:text-sm bg-white font-medium focus:outline-none focus:border-[#000000]"
                >
                  <option value="">{filter.label}</option>
                  {filter.options.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-500 uppercase tracking-wider border-b border-slate-200">
                  {columns.map((col) => (
                    <th
                      key={col.key}
                      className={`py-3 px-3 md:py-4 md:px-6 font-bold text-[10px] md:text-xs ${col.width ? `w-${col.width}` : ""}`}
                    >
                      {col.label}
                    </th>
                  ))}
                  <th className="py-3 px-3 md:py-4 md:px-6 font-bold text-right text-[10px] md:text-xs">{language === "en" ? "Actions" : "कार्रवाई"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {loading ? (
                  <tr>
                    <td colSpan={columns.length + 1} className="py-12 text-center text-slate-400">
                      {language === "en" ? "Loading..." : "लोड हो रहा है..."}
                    </td>
                  </tr>
                ) : data.length === 0 ? (
                  <tr>
                    <td colSpan={columns.length + 1} className="py-12 text-center text-slate-400">
                      {language === "en" ? "No records found." : "कोई रिकॉर्ड नहीं मिला।"}
                    </td>
                  </tr>
                ) : (
                  data.map((item) => (
                    <React.Fragment key={item.id}>
                      <tr className="hover:bg-slate-50/60 transition-colors hidden md:table-row">
                        {columns.map((col) => (
                          <td key={col.key} className={`py-3 px-3 md:py-4 md:px-6 text-[10px] md:text-xs ${col.width ? `w-${col.width}` : ""}`}>
                            {col.render ? col.render(item) : String(item[col.key] ?? "")}
                          </td>
                        ))}
                        <td className="py-3 px-3 md:py-4 md:px-6 text-right">
                          <div className="flex items-center justify-end gap-1 md:gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => handleViewDetail(item)}
                              className="px-2 py-1 md:px-3 md:py-1.5 rounded-md md:rounded-lg border border-slate-200 text-[10px] md:text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              {language === "en" ? "View" : "देखें"}
                            </button>
                            {statusOptions && onStatusUpdate && (
                              <select
                                value={item.status as string}
                                onChange={(e) => handleStatusChange(item.id, e.target.value)}
                                className="px-1.5 py-1 md:px-2.5 md:py-1.5 rounded-md md:rounded-lg border border-slate-200 text-[10px] md:text-xs bg-white font-medium text-slate-700 focus:outline-none focus:border-[#000000]"
                              >
                                {statusOptions.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            )}
                            <button
                              type="button"
                              onClick={() => setDeletingId(item.id)}
                              className="px-2 py-1 md:px-3 md:py-1.5 rounded-md md:rounded-lg border border-red-200 text-[10px] md:text-xs font-semibold text-red-700 hover:bg-red-50"
                            >
                              {language === "en" ? "Delete" : "हटाएं"}
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Mobile Card View */}
                      <tr className="md:hidden">
                        <td colSpan={columns.length + 1} className="p-4 md:p-0">
                          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                            {columns.map((col) => (
                              <div key={col.key} className="flex justify-between gap-2 py-1 border-b border-slate-100 last:border-0">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 w-1/3 shrink-0">{col.label}</span>
                                <span className="text-[10px] text-slate-900 text-right flex-1 break-words">{col.render ? col.render(item) : String(item[col.key] ?? "")}</span>
                              </div>
                            ))}
                            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 flex-wrap">
                              <button
                                type="button"
                                onClick={() => handleViewDetail(item)}
                                className="px-3 py-1.5 rounded-lg border border-slate-200 text-[10px] font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                {language === "en" ? "View" : "देखें"}
                              </button>
                              {statusOptions && onStatusUpdate && (
                                <select
                                  value={item.status as string}
                                  onChange={(e) => handleStatusChange(item.id, e.target.value)}
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-[10px] bg-white font-medium text-slate-700 focus:outline-none focus:border-[#000000]"
                                >
                                  {statusOptions.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              )}
                              <button
                                type="button"
                                onClick={() => setDeletingId(item.id)}
                                className="px-3 py-1.5 rounded-lg border border-red-200 text-[10px] font-semibold text-red-700 hover:bg-red-50"
                              >
                                {language === "en" ? "Delete" : "हटाएं"}
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    </React.Fragment>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="p-4 md:p-6 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3">
            <p className="text-[10px] md:text-xs text-slate-500">
              {language === "en"
                ? `Showing ${(page - 1) * limit + 1} to ${Math.min(page * limit, total)} of ${total}`
                : `कुल ${total} में से ${(page - 1) * limit + 1}-${Math.min(page * limit, total)}`}
            </p>
            <div className="flex items-center gap-1 md:gap-2">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="px-3 py-1.5 md:px-4 md:py-2 rounded-lg md:rounded-xl border border-slate-200 text-[10px] md:text-xs font-bold disabled:opacity-50 hover:bg-slate-50"
              >
                {language === "en" ? "Prev" : "पिछला"}
              </button>
              <span className="text-[10px] md:text-xs text-slate-600 font-semibold px-1">
                {page}/{totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="px-3 py-1.5 md:px-4 md:py-2 rounded-lg md:rounded-xl border border-slate-200 text-[10px] md:text-xs font-bold disabled:opacity-50 hover:bg-slate-50"
              >
                {language === "en" ? "Next" : "अगला"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {detailItem && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-xl max-w-lg w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center">
              <h3 className="text-lg font-black text-navy">{language === "en" ? "Record Details" : "रिकॉर्ड विवरण"}</h3>
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold"
              >
                {language === "en" ? "Close" : "बंद करें"}
              </button>
            </div>
            <div className="p-6 space-y-4">
{(detailFields || columns).map((col) => {
    const column = columns.find((c) => c.key === col.key);
    const value = detailItem[col.key];

    return (
      <div key={col.key}>
        <p className="text-[10px] uppercase font-bold tracking-wider text-slate-500 mb-1">
          {col.label}
        </p>
        <div className="text-sm text-slate-900 whitespace-pre-wrap break-words">
          {column?.render
            ? column.render(detailItem)
            : String(value ?? "")}
        </div>
      </div>
    );
  })}

  {renderDetailExtra?.(detailItem)}
            </div>
            <div className="p-6 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="px-6 py-2.5 bg-slate-800 text-white rounded-xl text-xs font-bold hover:bg-slate-700"
              >
                {language === "en" ? "Close" : "बंद करें"}
              </button>
            </div>
          </div>
        </div>
      )}

      {deletingId && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-xl max-w-sm w-full p-6 space-y-4">
            <h3 className="text-lg font-black text-navy">{language === "en" ? "Confirm Deletion" : "हटाने की पुष्टि करें"}</h3>
            <p className="text-sm text-slate-600">
              {language === "en" ? "Are you sure you want to delete this record? This action cannot be undone." : "क्या आप वाकई इस रिकॉर्ड को हटाना चाहते हैं? यह क्रिया पूर्ववत नहीं की जा सकती।"}
            </p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setDeletingId(null)}
                disabled={isDeleting}
                className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold hover:bg-slate-50"
              >
                {language === "en" ? "Cancel" : "रद्द करें"}
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={isDeleting}
                className="flex-1 px-4 py-2.5 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isDeleting
                  ? (language === "en" ? "Deleting..." : "हटाया जा रहा है...")
                  : (language === "en" ? "Delete" : "हटाएं")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}