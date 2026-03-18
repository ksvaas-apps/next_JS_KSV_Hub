"use client";

import { useState } from "react";
import { useLOV } from "@/app/hooks/useLOV";

interface FilterState {
  status: string[];
  subStatus: string[];
  assignedTo: string[];
}

export default function MailsPage() {
  const [viewMode, setViewMode] = useState<"myMails" | "teamMails" | "unreadMails" | "advanceSearch">("myMails");
  const [filters, setFilters] = useState<FilterState>({
    status: [],
    subStatus: [],
    assignedTo: [],
  });

  // Fetch LOV data
  const { data: lovData, loading: lovLoading } = useLOV([
    "Mail Status",
    "Task Status",
    "Group",
  ]);

  const statusOptions = lovData["Mail Status"] || [];
  const subStatusOptions = lovData["Task Status"] || [];
  const assignedToOptions = lovData["Group"] || [];

  /* ================= FILTER HANDLERS ================= */

  const handleStatusChange = (statusValue: string) => {
    setFilters(prev => ({
      ...prev,
      status: prev.status.includes(statusValue)
        ? prev.status.filter(s => s !== statusValue)
        : [...prev.status, statusValue],
    }));
  };

  const handleSubStatusChange = (subStatusValue: string) => {
    setFilters(prev => ({
      ...prev,
      subStatus: prev.subStatus.includes(subStatusValue)
        ? prev.subStatus.filter(s => s !== subStatusValue)
        : [...prev.subStatus, subStatusValue],
    }));
  };

  const handleAssignedToChange = (assignedValue: string) => {
    setFilters(prev => ({
      ...prev,
      assignedTo: prev.assignedTo.includes(assignedValue)
        ? prev.assignedTo.filter(a => a !== assignedValue)
        : [...prev.assignedTo, assignedValue],
    }));
  };

  const resetFilters = () => {
    setFilters({
      status: [],
      subStatus: [],
      assignedTo: [],
    });
  };

  /* ================= RENDER ================= */

  return (
    <div className="min-h-screen flex flex-col bg-gray-50">
      {/* HEADER */}
      <header className="bg-white shadow sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <h1 className="text-3xl font-bold text-gray-900">Mails Management</h1>
        </div>
      </header>

      {/* MAIN CONTENT */}
      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8">
        
        {/* VIEW MODE BUTTONS */}
        <div className="mb-8">
          <div className="flex flex-wrap gap-4 mb-4">
            <button
              onClick={() => {
                setViewMode("myMails");
                resetFilters();
              }}
              className={`px-6 py-2 rounded-lg font-medium transition-colors ${
                viewMode === "myMails"
                  ? "bg-blue-600 text-white shadow-md"
                  : "bg-white text-gray-700 border border-gray-300 hover:bg-gray-50"
              }`}
            >
              My Mails
            </button>

            <button
              onClick={() => {
                setViewMode("teamMails");
                resetFilters();
              }}
              className={`px-6 py-2 rounded-lg font-medium transition-colors ${
                viewMode === "teamMails"
                  ? "bg-blue-600 text-white shadow-md"
                  : "bg-white text-gray-700 border border-gray-300 hover:bg-gray-50"
              }`}
            >
              Team Mails
            </button>

            <button
              onClick={() => {
                setViewMode("unreadMails");
                resetFilters();
              }}
              className={`px-6 py-2 rounded-lg font-medium transition-colors ${
                viewMode === "unreadMails"
                  ? "bg-blue-600 text-white shadow-md"
                  : "bg-white text-gray-700 border border-gray-300 hover:bg-gray-50"
              }`}
            >
              Unread Mails
            </button>

            <button
              onClick={() => {
                setViewMode("advanceSearch");
                resetFilters();
              }}
              className={`px-6 py-2 rounded-lg font-medium transition-colors ${
                viewMode === "advanceSearch"
                  ? "bg-blue-600 text-white shadow-md"
                  : "bg-white text-gray-700 border border-gray-300 hover:bg-gray-50"
              }`}
            >
              Advance Search
            </button>
          </div>
        </div>

        {/* FILTERS SECTION */}
        <div className="bg-white rounded-lg shadow p-6 mb-8">
          <h2 className="text-xl font-semibold text-gray-900 mb-6">Filters</h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* STATUS MULTI-SELECT */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-3">
                Status
              </label>
              <div className="space-y-2 max-h-48 overflow-y-auto border border-gray-300 rounded-lg p-3 bg-gray-50">
                {lovLoading ? (
                  <p className="text-gray-500 text-sm">Loading...</p>
                ) : statusOptions.length > 0 ? (
                  statusOptions.map((option: any) => (
                    <label key={option.value} className="flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={filters.status.includes(option.value)}
                        onChange={() => handleStatusChange(option.value)}
                        className="h-4 w-4 text-blue-600 border-gray-300 rounded cursor-pointer"
                      />
                      <span className="ml-2 text-sm text-gray-700">
                        {option.label}
                      </span>
                    </label>
                  ))
                ) : (
                  <p className="text-gray-500 text-sm">No options available</p>
                )}
              </div>
              {filters.status.length > 0 && (
                <p className="text-xs text-gray-500 mt-2">
                  {filters.status.length} selected
                </p>
              )}
            </div>

            {/* SUB STATUS MULTI-SELECT */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-3">
                Sub Status
              </label>
              <div className="space-y-2 max-h-48 overflow-y-auto border border-gray-300 rounded-lg p-3 bg-gray-50">
                {lovLoading ? (
                  <p className="text-gray-500 text-sm">Loading...</p>
                ) : subStatusOptions.length > 0 ? (
                  subStatusOptions.map((option: any) => (
                    <label key={option.value} className="flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={filters.subStatus.includes(option.value)}
                        onChange={() => handleSubStatusChange(option.value)}
                        className="h-4 w-4 text-blue-600 border-gray-300 rounded cursor-pointer"
                      />
                      <span className="ml-2 text-sm text-gray-700">
                        {option.label}
                      </span>
                    </label>
                  ))
                ) : (
                  <p className="text-gray-500 text-sm">No options available</p>
                )}
              </div>
              {filters.subStatus.length > 0 && (
                <p className="text-xs text-gray-500 mt-2">
                  {filters.subStatus.length} selected
                </p>
              )}
            </div>

            {/* ASSIGNED TO MULTI-SELECT */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-3">
                Assigned To
              </label>
              <div className="space-y-2 max-h-48 overflow-y-auto border border-gray-300 rounded-lg p-3 bg-gray-50">
                {lovLoading ? (
                  <p className="text-gray-500 text-sm">Loading...</p>
                ) : assignedToOptions.length > 0 ? (
                  assignedToOptions.map((option: any) => (
                    <label key={option.value} className="flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={filters.assignedTo.includes(option.value)}
                        onChange={() => handleAssignedToChange(option.value)}
                        className="h-4 w-4 text-blue-600 border-gray-300 rounded cursor-pointer"
                      />
                      <span className="ml-2 text-sm text-gray-700">
                        {option.label}
                      </span>
                    </label>
                  ))
                ) : (
                  <p className="text-gray-500 text-sm">No options available</p>
                )}
              </div>
              {filters.assignedTo.length > 0 && (
                <p className="text-xs text-gray-500 mt-2">
                  {filters.assignedTo.length} selected
                </p>
              )}
            </div>
          </div>

          {/* FILTER ACTIONS */}
          <div className="flex gap-4 mt-6">
            <button
              onClick={resetFilters}
              className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
            >
              Reset Filters
            </button>
            <button
              className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors"
            >
              Apply Filters
            </button>
          </div>
        </div>

        {/* MAILS LIST SECTION - PLACEHOLDER */}
        <div className="bg-white rounded-lg shadow p-6">
          <div className="text-center py-12">
            <p className="text-gray-500 text-lg">
              {viewMode === "myMails" && "No mails in 'My Mails' view"}
              {viewMode === "teamMails" && "No mails in 'Team Mails' view"}
              {viewMode === "unreadMails" && "No mails in 'Unread Mails' view"}
              {viewMode === "advanceSearch" && "Use filters to search for mails"}
            </p>
          </div>
        </div>
      </main>

      {/* FOOTER */}
      <footer className="bg-gray-800 text-white mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="text-center text-sm text-gray-400">
            <p>&copy; 2026 KSV. All rights reserved.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
