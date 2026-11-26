
"use client";

import Image from "next/image";
import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  FaSignOutAlt,
  FaUsers,
  FaFileAlt,
  FaHandHoldingHeart,
  FaUserPlus,
  FaGraduationCap,
  FaSpinner,
} from "react-icons/fa";
import { useApp } from "@/context/AppContext";

export default function AdminDashboardPage() {
  const router = useRouter();
  const { language } = useApp();

  const [stats, setStats] = useState({
    contacts: 0,
    complaints: 0,
    donations: 0,
    volunteers: 0,
    internships: 0,
  });

  const [loading, setLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    let active = true;

    async function fetchStats() {
      try {
        const response = await fetch("/api/admin/stats", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
        });

        if (response.status === 401) {
          router.replace("/admin/login");
          return;
        }

        if (!response.ok) {
          throw new Error("Unable to fetch dashboard statistics");
        }

        const data = await response.json();

        if (!active) return;

        setStats({
          contacts: data.contacts || 0,
          complaints: data.complaints || 0,
          donations: data.donations || 0,
          volunteers: data.volunteers || 0,
          internships: data.internships || 0,
        });
      } catch (error) {
        console.error("Failed to fetch stats:", error);
      } finally {
        if (active) setLoading(false);
      }
    }

    fetchStats();

    return () => {
      active = false;
    };
  }, [router]);

  async function handleLogout() {
    if (loggingOut) return;

    setLoggingOut(true);

    try {
      const response = await fetch("/api/admin/logout", {
        method: "POST",
        credentials: "same-origin",
      });

      if (!response.ok) {
        throw new Error("Logout failed");
      }

      router.replace("/admin/login");
      router.refresh();
    } catch (error) {
      console.error("Logout error:", error);
      setLoggingOut(false);
      alert(
        language === "en"
          ? "Unable to logout. Please try again."
          : "लॉगआउट नहीं हो सका। कृपया दोबारा प्रयास करें।"
      );
    }
  }

  const modules = [
    {
      label: language === "en" ? "Contacts" : "संपर्क करें",
      value: stats.contacts,
      href: "/admin/contacts",
      color: "bg-blue-500",
    },
    {
      label: language === "en" ? "Complaints" : "शिकायतें",
      value: stats.complaints,
      href: "/admin/complaints",
      color: "bg-amber-500",
    },
    {
      label: language === "en" ? "Donations" : "दान",
      value: stats.donations,
      href: "/admin/donations",
      color: "bg-emerald-500",
    },
    {
      label: language === "en" ? "Volunteers" : "स्वयंसेवक",
      value: stats.volunteers,
      href: "/admin/volunteers",
      color: "bg-purple-500",
    },
    {
      label: language === "en" ? "Internships" : "इंटर्नशिप",
      value: stats.internships,
      href: "/admin/internships",
      color: "bg-pink-500",
    },
  ];

  return (
    <div className="bg-slate-50 min-h-screen">
      <header className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 md:p-8 mb-8">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#000000] flex items-center justify-center text-lg shadow-md overflow-hidden">
              <Image width={40} height={40}
                src="/images/logo/ddjc-logo.jpg"
                alt="DDJC Logo"
                className="h-full w-full object-cover"
              />
            </div>

            <div>
              <h1 className="font-black text-base tracking-tight text-[#0A2540]">
                {language === "en"
                  ? "DDJC Admin Portal"
                  : "DDJC एडमिन पोर्टल"}
              </h1>
              <p className="text-xs text-slate-500">
                {language === "en"
                  ? "Complaint and case management system"
                  : "शिकायत और मामला प्रबंधन प्रणाली"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 text-slate-200 px-4 py-2 rounded-xl text-xs font-bold transition-colors border border-slate-700 disabled:opacity-50"
          >
            <FaSignOutAlt />
            {loggingOut
              ? language === "en"
                ? "Signing out..."
                : "साइन आउट..."
              : language === "en"
                ? "Sign Out"
                : "साइन आउट"}
          </button>
        </div>
      </header>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-slate-600">
          <FaSpinner className="animate-spin mr-3" size={22} />
          <span>
            {language === "en"
              ? "Loading dashboard..."
              : "डैशबोर्ड लोड हो रहा है..."}
          </span>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {modules.map((mod) => (
            <Link
              key={mod.label}
              href={mod.href}
              className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow group block"
            >
              <div className="flex items-center justify-between mb-4">
                <div
                  className={`w-12 h-12 rounded-2xl ${mod.color} text-white flex items-center justify-center text-xl shadow-md`}
                >
                  {mod.label ===
                    (language === "en" ? "Contacts" : "संपर्क करें") && (
                    <FaUsers size={20} />
                  )}

                  {mod.label ===
                    (language === "en" ? "Complaints" : "शिकायतें") && (
                    <FaFileAlt size={20} />
                  )}

                  {mod.label ===
                    (language === "en" ? "Donations" : "दान") && (
                    <FaHandHoldingHeart size={20} />
                  )}

                  {mod.label ===
                    (language === "en" ? "Volunteers" : "स्वयंसेवक") && (
                    <FaUserPlus size={20} />
                  )}

                  {mod.label ===
                    (language === "en" ? "Internships" : "इंटर्नशिप") && (
                    <FaGraduationCap size={20} />
                  )}
                </div>

                <span className="text-3xl font-black text-[#0A2540]">
                  {mod.value}
                </span>
              </div>

              <p className="text-xs font-bold uppercase tracking-widest text-slate-500">
                {mod.label}
              </p>

              <p className="text-[10px] text-slate-400 mt-1 group-hover:text-[#000000] transition-colors">
                {language === "en"
                  ? "Click to manage records"
                  : "रिकॉर्ड प्रबंधित करने के लिए क्लिक करें"}
              </p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
