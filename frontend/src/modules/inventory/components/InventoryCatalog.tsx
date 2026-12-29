"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Eye, FileText } from "lucide-react";
import type { InventoryImage, InventoryOutputDetails } from "@/modules/inventory/types";
import inventoryClientService from "@/modules/inventory/services/inventoryClientService";
import { PageHeader } from "@/modules/inventory/components/InventoryUI";
import AiDetectionModal from "@/modules/inventory/components/AiDetectionModal";
import UploadedImagePreviewModal from "@/modules/inventory/components/UploadedImagePreviewModal";

type SortColumn = "file_name" | "netbuild_id" | "work_location" | "frab" | "power_capacity" | "additional_comment" | "upload_timestamp" | "user_name";

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];

function formatUpdatedOn(value?: string) {
    if (!value) return "—";
    return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(value));
}

function selectClass() {
    return "rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500";
}

function normalizeUser(value?: string) {
    return value?.trim().toLowerCase() ?? "";
}

// Location options are scoped to the active date range, matching the Angular catalog's filterImages().
function computeAvailableLocations(items: InventoryImage[], fromValue: string, toValue: string) {
    const from = fromValue ? new Date(`${fromValue}T00:00:00`) : null;
    const to = toValue ? new Date(`${toValue}T23:59:59`) : fromValue ? new Date(`${fromValue}T23:59:59`) : null;
    const dateFiltered = items.filter((item) => {
        if (!from && !to) return true;
        if (!item.upload_timestamp) return false;
        const ts = new Date(item.upload_timestamp);
        if (from && ts < from) return false;
        if (to && ts > to) return false;
        return true;
    });
    return [...new Set(dateFiltered.map((item) => item.work_location).filter(Boolean) as string[])].sort();
}

export default function InventoryCatalog() {
    const [items, setItems] = useState<InventoryImage[]>([]);
    const [status, setStatus] = useState<"loading" | "loaded" | "error">("loading");
    const [previewItem, setPreviewItem] = useState<InventoryImage | null>(null);

    // AI Detection modal — annotated image (visualize) + detection summary (output-data),
    // separate from the plain "Uploaded Image" preview, matching the Angular catalog's openVisualModal().
    const [detectionItem, setDetectionItem] = useState<InventoryImage | null>(null);
    const [detectionStatus, setDetectionStatus] = useState<"loading" | "loaded" | "error">("loading");
    const [detectionDetails, setDetectionDetails] = useState<InventoryOutputDetails | null>(null);

    // Filters — match the Angular catalog's controls row.
    const [selectedLocation, setSelectedLocation] = useState("");
    const [selectedFrab, setSelectedFrab] = useState("");
    const [selectedUsers, setSelectedUsers] = useState<Set<string>>(new Set());
    const [userFilterOpen, setUserFilterOpen] = useState(false);
    const userFilterRef = useRef<HTMLDivElement | null>(null);
    const [search, setSearch] = useState("");
    const [dateFrom, setDateFrom] = useState("");
    const [dateTo, setDateTo] = useState("");

    // Sorting — default: Updated On descending (latest first), matching the Angular default.
    const [sortColumn, setSortColumn] = useState<SortColumn>("upload_timestamp");
    const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");

    // Pagination
    const [pageSize, setPageSize] = useState(10);
    const [currentPage, setCurrentPage] = useState(1);

    useEffect(() => {
        let cancelled = false;
        inventoryClientService
            .listInventory()
            .then((data) => {
                if (!cancelled) {
                    setItems(data);
                    setStatus("loaded");
                }
            })
            .catch(() => {
                if (!cancelled) setStatus("error");
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const availableLocations = useMemo(
        () => computeAvailableLocations(items, dateFrom, dateTo),
        [items, dateFrom, dateTo]
    );

    const availableFrabs = useMemo(
        () =>
            [...new Set(
                items
                    .filter((item) => !selectedLocation || item.work_location?.toLowerCase() === selectedLocation.toLowerCase())
                    .map((item) => item.frab)
                    .filter(Boolean) as string[]
            )].sort(),
        [items, selectedLocation]
    );

    // "Updated By" options follow the location/FRAB selection, matching the Angular user filter.
    // Names are deduped on a trimmed, lower-cased key so casing/whitespace variants collapse into one entry.
    const availableUsers = useMemo(() => {
        const byKey = new Map<string, string>();
        items
            .filter((item) => !selectedLocation || item.work_location?.toLowerCase() === selectedLocation.toLowerCase())
            .filter((item) => !selectedFrab || item.frab?.toLowerCase() === selectedFrab.toLowerCase())
            .forEach((item) => {
                const key = normalizeUser(item.user_name);
                if (key && !byKey.has(key)) byKey.set(key, item.user_name!.trim());
            });
        return [...byKey.entries()]
            .map(([key, label]) => ({ key, label }))
            .sort((a, b) => a.label.localeCompare(b.label));
    }, [items, selectedLocation, selectedFrab]);

    useEffect(() => {
        if (!userFilterOpen) return;
        const onPointerDown = (event: MouseEvent) => {
            if (userFilterRef.current && !userFilterRef.current.contains(event.target as Node)) setUserFilterOpen(false);
        };
        document.addEventListener("mousedown", onPointerDown);
        return () => document.removeEventListener("mousedown", onPointerDown);
    }, [userFilterOpen]);

    const toggleUser = (user: string) => {
        setSelectedUsers((prev) => {
            const next = new Set(prev);
            if (next.has(user)) next.delete(user);
            else next.add(user);
            return next;
        });
        setCurrentPage(1);
    };


    const filteredImages = useMemo(() => {
        const text = search.trim().toLowerCase();
        const from = dateFrom ? new Date(`${dateFrom}T00:00:00`) : null;
        const to = dateTo ? new Date(`${dateTo}T23:59:59`) : dateFrom ? new Date(`${dateFrom}T23:59:59`) : null;

        const filtered = items.filter((item) => {
            const matchesText = text
                ? [item.file_name, item.id, item.netbuild_id].filter(Boolean).some((v) => v!.toLowerCase().includes(text))
                : true;
            const matchesLocation = selectedLocation ? item.work_location?.toLowerCase() === selectedLocation.toLowerCase() : true;
            const matchesFrab = selectedFrab ? item.frab?.toLowerCase() === selectedFrab.toLowerCase() : true;
            const matchesUser = selectedUsers.size > 0 ? selectedUsers.has(normalizeUser(item.user_name)) : true;
            let matchesDate = true;
            if (from || to) {
                if (!item.upload_timestamp) matchesDate = false;
                else {
                    const ts = new Date(item.upload_timestamp);
                    if (from && ts < from) matchesDate = false;
                    if (to && ts > to) matchesDate = false;
                }
            }
            return matchesText && matchesLocation && matchesFrab && matchesDate && matchesUser;
        });

        const sorted = [...filtered].sort((a, b) => {
            let valA: string | number = a[sortColumn] ?? "";
            let valB: string | number = b[sortColumn] ?? "";
            if (sortColumn === "upload_timestamp") {
                valA = valA ? new Date(valA as string).getTime() : 0;
                valB = valB ? new Date(valB as string).getTime() : 0;
            }
            if (valA < valB) return sortDirection === "asc" ? -1 : 1;
            if (valA > valB) return sortDirection === "asc" ? 1 : -1;
            return 0;
        });

        return sorted;
    }, [items, search, selectedLocation, selectedFrab, selectedUsers, dateFrom, dateTo, sortColumn, sortDirection]);

    const totalPages = Math.max(1, Math.ceil(filteredImages.length / pageSize));
    const pagedImages = filteredImages.slice((currentPage - 1) * pageSize, currentPage * pageSize);

    const openAiDetection = (item: InventoryImage) => {
        setDetectionItem(item);
        setDetectionStatus("loading");
        setDetectionDetails(null);
        inventoryClientService
            .getOutputDetails(item.id)
            .then((details) => {
                setDetectionDetails(details);
                setDetectionStatus("loaded");
            })
            .catch(() => setDetectionStatus("error"));
    };

    const closeAiDetection = () => {
        setDetectionItem(null);
        setDetectionDetails(null);
    };

    const sortBy = (column: SortColumn) => {
        if (sortColumn === column) {
            setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
        } else {
            setSortColumn(column);
            setSortDirection("asc");
        }
        setCurrentPage(1);
    };

    const clearFilters = () => {
        setSearch("");
        setDateFrom("");
        setDateTo("");
        setSelectedLocation("");
        setSelectedFrab("");
        setSelectedUsers(new Set());
        setCurrentPage(1);
    };

    // Fixed table layout — widths mirror the Angular catalog's `table-layout: fixed` grid.
    const columns: { key: SortColumn; label: string; width: number }[] = [
        { key: "file_name", label: "Name", width: 180 },
        { key: "netbuild_id", label: "Task ID", width: 110 },
        { key: "work_location", label: "Location (CLLI Code)", width: 140 },
        { key: "frab", label: "FRAB (Floor.Room.Suite.Aisle.Bay)", width: 150 },
        { key: "power_capacity", label: "Power Capacity (DC Plant, Type & No. of Rectifiers)", width: 170 },
        { key: "additional_comment", label: "Additional Comment", width: 180 },
        { key: "upload_timestamp", label: "Updated On", width: 150 },
        { key: "user_name", label: "Updated By", width: 150 },
    ];

    const ID_COLUMN_WIDTH = 120;
    const ACTION_COLUMN_WIDTH = 90;

    return (
        <div className="p-6 min-h-0 flex flex-col">
            <PageHeader title="List of Uploaded Images" subtitle="Previously processed inventory images." />

            <div className="mt-6 flex flex-wrap items-end gap-4">
                <label className="block">
                    <span className="text-xs font-semibold text-slate-500">Location (CLLI Code)</span>
                    <select
                        className={`mt-1 block ${selectClass()}`}
                        value={selectedLocation}
                        onChange={(e) => {
                            setSelectedLocation(e.target.value);
                            setSelectedFrab("");
                            setCurrentPage(1);
                        }}
                    >
                        <option value="">All Locations</option>
                        {availableLocations.map((location) => (
                            <option key={location} value={location}>{location}</option>
                        ))}
                    </select>
                </label>
                <label className="block">
                    <span className="text-xs font-semibold text-slate-500">FRAB (Floor.Room.Suite.Aisle.Bay)</span>
                    <select
                        className={`mt-1 block ${selectClass()}`}
                        value={selectedFrab}
                        disabled={!selectedLocation}
                        onChange={(e) => {
                            setSelectedFrab(e.target.value);
                            setCurrentPage(1);
                        }}
                    >
                        <option value="">All FRABs</option>
                        {availableFrabs.map((frab) => (
                            <option key={frab} value={frab}>{frab}</option>
                        ))}
                    </select>
                </label>
                <label className="block">
                    <span className="text-xs font-semibold text-slate-500">Search</span>
                    <input
                        type="search"
                        className={`mt-1 block w-64 ${selectClass()}`}
                        placeholder="Search by Netbuild ID / Task ID or File Name"
                        value={search}
                        onChange={(e) => {
                            setSearch(e.target.value);
                            setCurrentPage(1);
                        }}
                    />
                </label>
                <label className="block">
                    <span className="text-xs font-semibold text-slate-500">From Date</span>
                    <input
                        type="date"
                        className={`mt-1 block ${selectClass()}`}
                        value={dateFrom}
                        onChange={(e) => {
                            const nextFrom = e.target.value;
                            const nextTo = nextFrom ? dateTo : "";
                            setDateFrom(nextFrom);
                            if (!nextFrom) setDateTo("");
                            if (selectedLocation && !computeAvailableLocations(items, nextFrom, nextTo).includes(selectedLocation)) {
                                setSelectedLocation("");
                                setSelectedFrab("");
                            }
                            setCurrentPage(1);
                        }}
                    />
                </label>
                <label className="block">
                    <span className="text-xs font-semibold text-slate-500">To Date</span>
                    <input
                        type="date"
                        className={`mt-1 block ${selectClass()}`}
                        value={dateTo}
                        disabled={!dateFrom}
                        min={dateFrom || undefined}
                        onChange={(e) => {
                            const nextTo = e.target.value;
                            setDateTo(nextTo);
                            if (selectedLocation && !computeAvailableLocations(items, dateFrom, nextTo).includes(selectedLocation)) {
                                setSelectedLocation("");
                                setSelectedFrab("");
                            }
                            setCurrentPage(1);
                        }}
                    />
                </label>
                <button
                    type="button"
                    onClick={clearFilters}
                    className="rounded-full border border-red-300 px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-50"
                >
                    Clear
                </button>
            </div>

            {status === "loading" && <p className="mt-6 text-sm text-slate-500">Loading catalog...</p>}
            {status === "error" && <p className="mt-6 text-sm text-red-600">Failed to load the inventory catalog.</p>}

            {status === "loaded" && (
                <div className="mt-6 overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm flex-1">
                    <table className="min-w-full table-fixed divide-y divide-slate-100 text-sm" style={{ minWidth: 1400 }}>
                        <colgroup>
                            <col style={{ width: ID_COLUMN_WIDTH }} />
                            {columns.map((column) => (
                                <col key={column.key} style={{ width: column.width }} />
                            ))}
                            <col style={{ width: ACTION_COLUMN_WIDTH }} />
                            <col style={{ width: ACTION_COLUMN_WIDTH }} />
                        </colgroup>
                        <thead>
                            <tr className="bg-slate-50 text-left text-xs font-semibold text-slate-500">
                                <th className="px-3 py-2 align-top">ID</th>
                                {columns.map((column) => (
                                    <th
                                        key={column.key}
                                        onClick={() => sortBy(column.key)}
                                        className="cursor-pointer px-3 py-2 align-top hover:text-blue-600"
                                    >
                                        <div className="flex min-w-0 items-start gap-1">
                                            <span
                                                title={column.label}
                                                className="min-w-0 flex-1 wrap-break-word"
                                                style={{
                                                    display: "-webkit-box",
                                                    WebkitLineClamp: 2,
                                                    WebkitBoxOrient: "vertical",
                                                    overflow: "hidden",
                                                    textOverflow: "ellipsis",
                                                    lineHeight: "1.3em",
                                                    maxHeight: "2.6em",
                                                }}
                                            >
                                                {column.label}
                                            </span>

                                            {sortColumn === column.key && (
                                                <span className="shrink-0 text-[12px] leading-[1.3em] text-blue-600">
                                                    {sortDirection === "asc" ? "↑" : "↓"}
                                                </span>
                                            )}

                                            {column.key === "user_name" && (
                                                <div className="relative shrink-0" ref={userFilterRef}>
                                                    <button
                                                        type="button"
                                                        title="Filter by user"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setUserFilterOpen((prev) => !prev);
                                                        }}
                                                        className={`rounded p-0.5 ${selectedUsers.size > 0 ? "text-blue-600" : "text-slate-400"} hover:bg-slate-200`}
                                                    >
                                                        <ChevronDown className="h-3.5 w-3.5" />
                                                    </button>
                                                    {userFilterOpen && (
                                                        <div
                                                            onClick={(e) => e.stopPropagation()}
                                                            className="absolute right-0 top-full z-20 mt-1 w-56 rounded-lg border border-slate-200 bg-white p-2 shadow-lg"
                                                        >
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setSelectedUsers(new Set());
                                                                    setCurrentPage(1);
                                                                }}
                                                                className="mb-1 w-full rounded px-2 py-1 text-left text-xs font-semibold text-blue-600 hover:bg-blue-50"
                                                            >
                                                                Clear selection
                                                            </button>
                                                            <div className="max-h-52 overflow-y-auto">
                                                                {availableUsers.length === 0 && (
                                                                    <p className="px-2 py-1 text-xs font-normal text-slate-500">No users available.</p>
                                                                )}
                                                                {availableUsers.map(({ key, label }) => (
                                                                    <label key={key} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs font-normal text-slate-700 hover:bg-slate-50">
                                                                        <input
                                                                            type="checkbox"
                                                                            checked={selectedUsers.has(key)}
                                                                            onChange={() => toggleUser(key)}
                                                                        />
                                                                        <span className="truncate" title={label}>{label}</span>
                                                                    </label>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    </th>
                                ))}
                                <th className="px-3 py-2 align-top">Uploaded Image</th>
                                <th className="px-3 py-2 align-top">AI Detection</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {pagedImages.map((item) => (
                                <tr key={item.id} className="hover:bg-slate-50">
                                    <td className="truncate px-3 py-2 text-xs text-slate-500" title={item.id}>{item.id}</td>
                                    <td className="truncate px-3 py-2" title={item.file_name}>{item.file_name ?? "—"}</td>
                                    <td className="truncate px-3 py-2" title={item.netbuild_id}>{item.netbuild_id ?? "—"}</td>
                                    <td className="truncate px-3 py-2" title={item.work_location}>{item.work_location ?? "—"}</td>
                                    <td className="truncate px-3 py-2" title={item.frab}>{item.frab ?? "—"}</td>
                                    <td className="truncate px-3 py-2" title={item.power_capacity}>{item.power_capacity ?? "—"}</td>
                                    <td className="truncate px-3 py-2" title={item.additional_comment}>{item.additional_comment ?? "—"}</td>
                                    <td className="truncate px-3 py-2" title={formatUpdatedOn(item.upload_timestamp)}>{formatUpdatedOn(item.upload_timestamp)}</td>
                                    <td className="truncate px-3 py-2" title={item.user_name ?? "—"}>{item.user_name ?? "—"}</td>
                                    <td className="px-3 py-2">
                                        <button type="button" title="Preview" onClick={() => setPreviewItem(item)} className="rounded p-1 text-blue-600 hover:bg-blue-50">
                                            <FileText className="h-4 w-4" />
                                        </button>
                                    </td>
                                    <td className="px-3 py-2">
                                        <button type="button" title="AI detection results" onClick={() => openAiDetection(item)} className="rounded p-1 text-blue-600 hover:bg-blue-50">
                                            <Eye className="h-4 w-4" />
                                        </button>
                                    </td>
                                </tr>
                            ))}
                            {pagedImages.length === 0 && (
                                <tr>
                                    <td colSpan={columns.length + 3} className="px-3 py-10 text-center text-slate-500">
                                        No images match your filters.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            )}

            {status === "loaded" && filteredImages.length > 0 && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-4 text-sm text-slate-500">
                    <div className="flex items-center gap-4">
                        <span><strong className="text-slate-800">{filteredImages.length}</strong> of <strong className="text-slate-800">{items.length}</strong> records</span>
                        <label className="flex items-center gap-2">
                            Records per page:
                            <select
                                className={selectClass()}
                                value={pageSize}
                                onChange={(e) => {
                                    setPageSize(Number(e.target.value));
                                    setCurrentPage(1);
                                }}
                            >
                                {PAGE_SIZE_OPTIONS.map((size) => (
                                    <option key={size} value={size}>{size}</option>
                                ))}
                            </select>
                        </label>
                    </div>
                    <div className="flex items-center gap-3">
                        <button type="button" title="Previous page" disabled={currentPage <= 1} onClick={() => setCurrentPage((p) => p - 1)} className="rounded p-1.5 disabled:opacity-30">
                            <ChevronLeft className="h-4 w-4" />
                        </button>
                        <span><strong className="text-slate-800">{currentPage}</strong> of <strong className="text-slate-800">{totalPages}</strong></span>
                        <button type="button" title="Next page" disabled={currentPage >= totalPages} onClick={() => setCurrentPage((p) => p + 1)} className="rounded p-1.5 disabled:opacity-30">
                            <ChevronRight className="h-4 w-4" />
                        </button>
                    </div>
                </div>
            )}

            {previewItem && (
                <UploadedImagePreviewModal key={previewItem.id} item={previewItem} onClose={() => setPreviewItem(null)} />
            )}

            {detectionItem && (
                <AiDetectionModal key={detectionItem.id} item={detectionItem} details={detectionDetails} status={detectionStatus} onClose={closeAiDetection} />
            )}
        </div>
    );
}
