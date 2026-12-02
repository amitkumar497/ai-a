import React, { useEffect, useState } from 'react';
import { BarChart3, BookPlus, Megaphone, RefreshCw, Shield, Trash2, Users } from 'lucide-react';
import { CLASS_GROUPS, SUBJECTS } from '../lib/education';
import type { ClassGroup, PlanId } from '../lib/education';
import {
  adminCreateAnnouncement,
  adminCreateCourse,
  adminDeleteAnnouncement,
  adminDeleteCourse,
  adminUpdateUserPlanOrRole,
  fetchAdminDashboardData,
} from '../lib/firestoreService';
import type { AnnouncementDoc, CourseDoc, UserProfileDoc } from '../lib/firestoreService';

interface AdminPanelProps {
  isAdmin: boolean;
  adminEmail?: string;
  onRefreshPublicData: () => Promise<void>;
}

interface ServerAdminMetrics {
  totalAiCalls: number;
  featureCounts: { tutor: number; camera: number; quiz: number; voice: number };
  activeTodayCount: number;
  verifiedSubscriptionsCount: number;
  totalRevenueInr: number;
}

export function AdminPanel({ isAdmin, adminEmail, onRefreshPublicData }: AdminPanelProps) {
  const [users, setUsers] = useState<UserProfileDoc[]>([]);
  const [courses, setCourses] = useState<CourseDoc[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementDoc[]>([]);
  const [usageLogsCount, setUsageLogsCount] = useState(0);
  const [serverMetrics, setServerMetrics] = useState<ServerAdminMetrics | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // New Course Form
  const [courseTitle, setCourseTitle] = useState('');
  const [courseSubject, setCourseSubject] = useState(SUBJECTS[0].name);
  const [courseClass, setCourseClass] = useState<ClassGroup>('9-10');
  const [courseDesc, setCourseDesc] = useState('');

  // New Announcement Form
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annAudience, setAnnAudience] = useState<'all' | 'students' | 'premium'>('all');

  const loadAll = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const metricsRes = await fetch('/api/admin/metrics');
      if (metricsRes.ok) {
        setServerMetrics((await metricsRes.json()) as ServerAdminMetrics);
      }
      if (isAdmin) {
        const data = await fetchAdminDashboardData();
        setUsers(data.users);
        setCourses(data.courses);
        setAnnouncements(data.announcements);
        setUsageLogsCount(data.usageLogs.length);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load admin records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [isAdmin]);

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseTitle.trim() || !courseDesc.trim()) return;
    await adminCreateCourse({
      title: courseTitle.trim(),
      subject: courseSubject,
      classGroup: courseClass,
      board: 'CBSE',
      description: courseDesc.trim(),
      lessonsCount: 12,
      isPublished: true,
    });
    setCourseTitle('');
    setCourseDesc('');
    await loadAll();
    await onRefreshPublicData();
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) return;
    await adminCreateAnnouncement({
      title: annTitle.trim(),
      body: annBody.trim(),
      audience: annAudience,
      authorEmail: adminEmail || 'amardeep989690@gmail.com',
    });
    setAnnTitle('');
    setAnnBody('');
    await loadAll();
    await onRefreshPublicData();
  };

  const handlePlanChange = async (uid: string, plan: PlanId) => {
    await adminUpdateUserPlanOrRole(uid, { plan });
    await loadAll();
  };

  if (!isAdmin) {
    return (
      <section className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2">
        <Shield className="w-8 h-8 text-purple-600 mx-auto" />
        <h2 className="text-lg font-semibold text-slate-900">Admin Access Protected</h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          Sign in with an authorized administrator Google account to manage registered students, subscriptions, courses, announcements, and AI usage analytics.
        </p>
      </section>
    );
  }

  return (
    <section aria-label="Admin Dashboard" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">AMIT EDU AI Admin Console</h2>
          <p className="text-xs text-slate-500">
            Monitor students, verified subscriptions, courses, announcements, and Gemini AI usage.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Analytics
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {errorMsg}
        </div>
      )}

      {/* Analytics KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-blue-600" />
            Registered Students
          </div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {users.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="text-xs text-slate-500">Active Today</div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {serverMetrics?.activeTodayCount ?? 0}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="text-xs text-slate-500">Verified Revenue</div>
          <div className="text-2xl font-bold text-emerald-700 tabular-nums mt-1">
            ₹{serverMetrics?.totalRevenueInr ?? 0}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <BarChart3 className="w-3.5 h-3.5 text-purple-600" />
            Total AI Requests
          </div>
          <div className="text-2xl font-bold text-purple-700 tabular-nums mt-1">
            {(serverMetrics?.totalAiCalls ?? 0) + usageLogsCount}
          </div>
        </div>
      </div>

      {/* AI Usage Breakdown */}
      {serverMetrics && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">AI Usage Monitoring by Engine</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <div className="text-slate-500">3D Avatar Tutor</div>
              <div className="text-lg font-bold text-slate-900 tabular-nums">
                {serverMetrics.featureCounts.tutor}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <div className="text-slate-500">Camera Vision</div>
              <div className="text-lg font-bold text-slate-900 tabular-nums">
                {serverMetrics.featureCounts.camera}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <div className="text-slate-500">AI Quiz Generator</div>
              <div className="text-lg font-bold text-slate-900 tabular-nums">
                {serverMetrics.featureCounts.quiz}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <div className="text-slate-500">Voice TTS Calls</div>
              <div className="text-lg font-bold text-slate-900 tabular-nums">
                {serverMetrics.featureCounts.voice}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* User & Subscription Management */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
        <h3 className="text-base font-semibold text-slate-900">
          Student & Subscription Management
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-4 font-semibold">Student</th>
                <th className="py-2 pr-4 font-semibold">Class / Board</th>
                <th className="py-2 pr-4 font-semibold">AI Calls</th>
                <th className="py-2 pr-4 font-semibold">Subscription Plan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.uid}>
                  <td className="py-2.5 pr-4">
                    <div className="font-semibold text-slate-900">{u.displayName}</div>
                    <div className="text-slate-500">{u.email}</div>
                  </td>
                  <td className="py-2.5 pr-4 text-slate-700">
                    Class {u.classGroup} · {u.board}
                  </td>
                  <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-700">
                    {u.aiQuestionsUsed}
                  </td>
                  <td className="py-2.5 pr-4">
                    <select
                      aria-label={`Plan for ${u.displayName}`}
                      value={u.plan}
                      onChange={(e) => void handlePlanChange(u.uid, e.target.value as PlanId)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-900"
                    >
                      <option value="free">Free</option>
                      <option value="student">Student (₹99)</option>
                      <option value="premium">Premium (₹199)</option>
                      <option value="family">Family (₹299)</option>
                    </select>
                  </td>
                </tr>
              ))}
              {users.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-slate-500">
                    No registered student documents found in Firestore yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Course Management & Announcements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex items-center gap-2">
            <BookPlus className="w-4 h-4 text-blue-600" />
            <h3 className="text-base font-semibold text-slate-900">Course Management</h3>
          </div>
          <form onSubmit={(e) => void handleCreateCourse(e)} className="space-y-3">
            <input
              type="text"
              required
              value={courseTitle}
              onChange={(e) => setCourseTitle(e.target.value)}
              placeholder="Course title (e.g. Algebra Foundations)"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={courseSubject}
                onChange={(e) => setCourseSubject(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium"
              >
                {SUBJECTS.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </select>
              <select
                value={courseClass}
                onChange={(e) => setCourseClass(e.target.value as ClassGroup)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium"
              >
                {CLASS_GROUPS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              required
              rows={2}
              value={courseDesc}
              onChange={(e) => setCourseDesc(e.target.value)}
              placeholder="Short syllabus summary..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
            >
              Publish Course
            </button>
          </form>

          <div className="space-y-2 pt-2 border-t border-slate-100 max-h-56 overflow-y-auto">
            {courses.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-900">{c.title}</div>
                  <div className="text-slate-500">
                    {c.subject} · Class {c.classGroup}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await adminDeleteCourse(c.id);
                    await loadAll();
                    await onRefreshPublicData();
                  }}
                  aria-label={`Delete course ${c.title}`}
                  className="text-slate-400 hover:text-red-600 p-1"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-purple-600" />
            <h3 className="text-base font-semibold text-slate-900">Platform Announcements</h3>
          </div>
          <form onSubmit={(e) => void handleCreateAnnouncement(e)} className="space-y-3">
            <input
              type="text"
              required
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              placeholder="Announcement headline"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
            />
            <select
              value={annAudience}
              onChange={(e) => setAnnAudience(e.target.value as 'all' | 'students' | 'premium')}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium"
            >
              <option value="all">All Users</option>
              <option value="students">All Students</option>
              <option value="premium">Premium Subscribers</option>
            </select>
            <textarea
              required
              rows={2}
              value={annBody}
              onChange={(e) => setAnnBody(e.target.value)}
              placeholder="Announcement details..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-purple-600 text-white text-xs font-semibold hover:bg-purple-700"
            >
              Post Announcement
            </button>
          </form>

          <div className="space-y-2 pt-2 border-t border-slate-100 max-h-56 overflow-y-auto">
            {announcements.map((a) => (
              <div
                key={a.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-900">{a.title}</div>
                  <div className="text-slate-500 line-clamp-1">{a.body}</div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await adminDeleteAnnouncement(a.id);
                    await loadAll();
                    await onRefreshPublicData();
                  }}
                  aria-label={`Delete announcement ${a.title}`}
                  className="text-slate-400 hover:text-red-600 p-1"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
