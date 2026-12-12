import React, { useState } from 'react';
import { Award, CheckCircle2, Download, Printer, ShieldCheck, X } from 'lucide-react';
import { AcademyCourseItem, AcademyProgressItem } from '../../types/social';
import { Language } from '../../lib/i18n';

interface CertificateModalProps {
  course: AcademyCourseItem;
  progress: AcademyProgressItem;
  studentName: string;
  lang: Language;
  onClose: () => void;
}

export const CertificateModal: React.FC<CertificateModalProps> = ({
  course,
  progress,
  studentName,
  lang,
  onClose,
}) => {
  const [downloading, setDownloading] = useState(false);
  const displayName = (studentName || progress.studentName || 'Student').trim();
  const serial = progress.certificateId || `USYFX-${new Date().getFullYear()}-GRAD`;
  const issuedDate =
    progress.certificateIssuedAt ||
    new Date().toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });

  const handleDownloadPng = () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1600;
      canvas.height = 1120;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Dark navy outer backdrop
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 1600, 1120);

      // Subtle emerald gradient accent top-right
      const glow = ctx.createRadialGradient(1380, 180, 20, 1380, 180, 520);
      glow.addColorStop(0, 'rgba(5, 150, 105, 0.25)');
      glow.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, 1600, 1120);

      // Inner parchment-navy certificate surface
      ctx.fillStyle = '#111c33';
      ctx.fillRect(54, 54, 1492, 1012);

      // Outer gold/emerald double border
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 4;
      ctx.strokeRect(54, 54, 1492, 1012);

      ctx.strokeStyle = 'rgba(217, 119, 6, 0.65)';
      ctx.lineWidth = 2;
      ctx.strokeRect(74, 74, 1452, 972);

      // Corner ornaments
      ctx.fillStyle = '#10b981';
      const corners = [
        [74, 74],
        [1526, 74],
        [74, 1046],
        [1526, 1046],
      ];
      for (const [cx, cy] of corners) {
        ctx.beginPath();
        ctx.arc(cx, cy, 8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Header Brand
      ctx.textAlign = 'center';
      ctx.fillStyle = '#34d399';
      ctx.font = 'bold 28px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('USY FX ACADEMY', 800, 165);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 19px "DM Sans", system-ui, sans-serif';
      ctx.fillText('TRADING EDUCATION & MARKET MASTERY', 800, 202);

      // Divider
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(560, 236);
      ctx.lineTo(1040, 236);
      ctx.stroke();

      // Main Title
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 58px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('Certificate of Completion', 800, 326);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 24px "DM Sans", system-ui, sans-serif';
      ctx.fillText('THIS PROUDLY CERTIFIES THAT', 800, 405);

      // Student Name
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 64px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(displayName.slice(0, 38), 800, 498);

      // Underline for student name
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(390, 526);
      ctx.lineTo(1210, 526);
      ctx.stroke();

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '400 24px "DM Sans", system-ui, sans-serif';
      ctx.fillText(
        'has successfully completed all modules, lessons, and assessments in',
        800,
        594,
      );

      // Course Title
      ctx.fillStyle = '#34d399';
      ctx.font = 'bold 38px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(course.title.slice(0, 60), 800, 666);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 21px "DM Sans", system-ui, sans-serif';
      ctx.fillText(
        `${course.modulesCount} Modules · ${course.lessonsCount} Lessons Completed · 100% Curriculum Mastery`,
        800,
        724,
      );

      // Footer Signatures & Serial
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(190, 905);
      ctx.lineTo(520, 905);
      ctx.moveTo(1080, 905);
      ctx.lineTo(1410, 905);
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 22px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(course.instructorName.slice(0, 30), 355, 888);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 18px "DM Sans", system-ui, sans-serif';
      ctx.fillText('Lead Instructor · Usy FX Academy', 355, 938);

      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 22px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(issuedDate, 1245, 888);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 18px "DM Sans", system-ui, sans-serif';
      ctx.fillText('Date Issued', 1245, 938);

      // Seal circle center
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(800, 895, 56, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
      ctx.fill();
      ctx.fillStyle = '#34d399';
      ctx.font = 'bold 18px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('VERIFIED', 800, 891);
      ctx.font = '600 14px "JetBrains Mono", monospace';
      ctx.fillText('USY FX', 800, 914);

      ctx.fillStyle = '#64748b';
      ctx.font = '500 16px "JetBrains Mono", monospace';
      ctx.fillText(`Certificate ID: ${serial}`, 800, 1004);

      const link = document.createElement('a');
      link.download = `Usy_FX_Academy_Certificate_${serial}.png`;
      link.href = canvas.toDataURL('image/png');
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setDownloading(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto print:static print:bg-white print:p-0">
      <div className="relative w-full max-w-4xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden print:border-0 print:shadow-none print:max-w-none">
        {/* Top Modal Controls (hidden on print) */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 print:hidden">
          <div className="flex items-center gap-2.5">
            <Award className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            <h3 className="font-display font-bold text-slate-900 dark:text-white text-base">
              {lang === 'ha'
                ? 'Takardar Shaidar Kammala Karatu'
                : 'Certificate of Completion'}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={downloading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              <Download className="w-4 h-4" />
              {lang === 'ha' ? 'Sauke PNG' : 'Download PNG'}
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              {lang === 'ha' ? 'Buga (Print)' : 'Print'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close certificate"
              className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Visual Certificate Canvas */}
        <div className="p-4 sm:p-8 bg-slate-100 dark:bg-slate-950 print:p-0 print:bg-white">
          <div className="relative bg-slate-950 text-white rounded-xl border-2 border-emerald-500/80 p-6 sm:p-12 shadow-xl overflow-hidden print:rounded-none">
            {/* Inner subtle frame */}
            <div className="relative border border-amber-500/45 rounded-lg px-5 py-8 sm:px-10 sm:py-12 text-center">
              <div className="flex flex-col items-center">
                <div className="w-12 h-12 rounded-2xl bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center mb-3">
                  <ShieldCheck className="w-7 h-7 text-emerald-400" />
                </div>
                <p className="font-display font-extrabold tracking-[0.22em] text-emerald-400 text-sm sm:text-base uppercase">
                  Usy FX Academy
                </p>
                <p className="text-[11px] sm:text-xs tracking-[0.16em] text-slate-400 uppercase mt-1">
                  Trading Education &amp; Market Mastery
                </p>
              </div>

              <div className="w-36 h-px bg-emerald-500/40 mx-auto my-6" />

              <h2 className="font-display text-2xl sm:text-4xl font-bold text-white tracking-tight">
                Certificate of Completion
              </h2>
              <p className="text-xs sm:text-sm uppercase tracking-[0.18em] text-slate-400 mt-5">
                {lang === 'ha'
                  ? 'Wannan takardar tana tabbatar da cewa'
                  : 'This proudly certifies that'}
              </p>

              <p className="font-display text-2xl sm:text-4xl font-extrabold text-white mt-3 pb-3 border-b-2 border-amber-500/70 max-w-xl mx-auto">
                {displayName}
              </p>

              <p className="text-sm sm:text-base text-slate-300 mt-5 max-w-xl mx-auto">
                {lang === 'ha'
                  ? 'ya kammala dukkan darussa da jarabawa cikin nasara a cikin kwas ɗin:'
                  : 'has successfully completed all modules, lessons, and assessments in'}
              </p>

              <p className="font-display text-lg sm:text-2xl font-bold text-emerald-400 mt-2">
                {course.title}
              </p>

              <p className="text-xs sm:text-sm text-slate-400 mt-2 tabular-nums">
                {course.modulesCount} Modules · {course.lessonsCount} Lessons · 100% Curriculum Completed
              </p>

              <div className="mt-10 pt-6 grid grid-cols-1 sm:grid-cols-3 gap-6 items-center">
                <div className="text-center">
                  <p className="font-display font-semibold text-white text-sm border-b border-slate-700 pb-1.5 mx-6">
                    {course.instructorName}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1.5">
                    Lead Instructor · Usy FX Academy
                  </p>
                </div>

                <div className="flex flex-col items-center justify-center">
                  <div className="w-16 h-16 rounded-full border-2 border-emerald-500 bg-emerald-500/10 flex flex-col items-center justify-center">
                    <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                    <span className="text-[9px] font-bold tracking-wider text-emerald-300 mt-0.5">
                      VERIFIED
                    </span>
                  </div>
                </div>

                <div className="text-center">
                  <p className="font-display font-semibold text-white text-sm border-b border-slate-700 pb-1.5 mx-6">
                    {issuedDate}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1.5">
                    {lang === 'ha' ? 'Ranar Bayarwa' : 'Date Issued'}
                  </p>
                </div>
              </div>

              <p className="mt-7 font-mono text-[11px] text-slate-500">
                Certificate ID: {serial}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
