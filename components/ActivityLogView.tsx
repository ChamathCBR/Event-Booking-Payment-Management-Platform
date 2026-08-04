import React, { useState, useMemo } from 'react';
import { useStore } from '../store';
import { Button } from './ui/Button';
import { Activity, Search, Filter, Calendar as CalendarIcon, User as UserIcon, Tag, ArrowLeft } from 'lucide-react';

const getFirstName = (nameString: string) => {
  if (!nameString) return '';
  const beforeAt = nameString.split('@')[0];
  const firstPart = beforeAt.split(/[\s._-]/)[0];
  return firstPart.charAt(0).toUpperCase() + firstPart.slice(1).toLowerCase();
};

export const ActivityLogView: React.FC = () => {
  const { currentBooking, setView, goBack } = useStore();
  const [searchTerm, setSearchTerm] = useState('');
  const [actionFilter, setActionFilter] = useState<string>('all');
  const [userFilter, setUserFilter] = useState<string>('all');

  const baseLogs = useMemo(() => {
    if (!currentBooking) return [];

    let logs = currentBooking.activityLog || [];

    // Inject a synthetic 'Booking Created' or 'Inquiry Received' log if it doesn't exist
    if (!logs.some(log => log.action === 'Booking Created' || log.action === 'Inquiry Received')) {
      const creationDate = currentBooking.createdAt ? new Date(currentBooking.createdAt) : new Date(currentBooking.date);
      // Ensure the creation date is valid, fallback to now if extremely invalid
      const validDate = isNaN(creationDate.getTime()) ? new Date() : creationDate;
      
      const isInitialInquiry = currentBooking.status === 'inquiry' || currentBooking.status === 'proposal sent' || currentBooking.source === 'Website Form';
      
      logs = [
        ...logs,
        {
          id: `synthetic-creation-${currentBooking.id}`,
          date: validDate.toISOString(),
          user: 'System',
          action: isInitialInquiry ? 'Inquiry Received' : 'Booking Created',
          details: isInitialInquiry 
            ? (currentBooking.source === 'Website Form' ? 'New inquiry received from Google Sheets' : 'Initial inquiry recorded')
            : 'Initial booking record created'
        }
      ];
    }
    return logs;
  }, [currentBooking]);

  const filteredLogs = useMemo(() => {
    return baseLogs
      .filter((log) => {
        const matchesSearch =
          log.action.toLowerCase().includes(searchTerm.toLowerCase()) ||
          (log.details && log.details.toLowerCase().includes(searchTerm.toLowerCase())) ||
          log.user.toLowerCase().includes(searchTerm.toLowerCase());

        const matchesAction = actionFilter === 'all' || log.action === actionFilter;
        const matchesUser = userFilter === 'all' || log.user === userFilter;

        return matchesSearch && matchesAction && matchesUser;
      })
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [baseLogs, searchTerm, actionFilter, userFilter]);

  const uniqueActions = useMemo(() => {
    const actions = new Set(baseLogs.map(log => log.action));
    return Array.from(actions).sort();
  }, [baseLogs]);

  const uniqueUsers = useMemo(() => {
    const users = new Set(baseLogs.map(log => log.user));
    return Array.from(users).sort();
  }, [baseLogs]);

  if (!currentBooking) {
    return (
      <div className="flex-1 flex items-center justify-center bg-neon-dark min-h-screen">
        <div className="text-gray-400">No booking selected.</div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto bg-neon-dark min-h-screen relative">
      <div className="w-full mx-auto p-4 md:p-8 relative z-10">
        <div className="mb-6 flex flex-col gap-4">
          <div className="flex items-center">
            <Button variant="ghost" onClick={() => goBack()} className="text-sm -ml-4 text-gray-400 hover:text-white">
              <ArrowLeft size={16} className="mr-2" /> Back to Booking
            </Button>
          </div>
          <div>
            <h1 className="text-3xl font-display font-bold text-white mb-2 flex items-center gap-3">
              <Activity className="text-neon-blue" size={32} />
              Activity Log
            </h1>
            <p className="text-gray-400">
              Comprehensive history of all actions performed on this booking.
            </p>
          </div>
        </div>

        <div className="bg-[#11131A] rounded-[22px] w-full border border-gray-800/50 flex flex-col overflow-hidden">
          {/* Controls Bar */}
          <div className="p-4 border-b border-gray-800/50 flex flex-col md:flex-row gap-4 items-center bg-[#151821]">
            <div className="relative flex-1 w-full relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500 w-4 h-4" />
              <input
                type="text"
                placeholder="Search logs..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-black border border-gray-800 rounded-lg pl-10 pr-4 py-2 text-white focus:outline-none focus:border-neon-blue text-sm transition-colors"
              />
            </div>
            <div className="flex items-center gap-3 w-full md:w-auto">
              <div className="relative group">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Tag className="h-4 w-4 text-gray-500" />
                </div>
                <select
                  value={actionFilter}
                  onChange={(e) => setActionFilter(e.target.value)}
                  className="pl-9 pr-8 py-2 bg-black border border-gray-800 rounded-lg text-white text-sm focus:outline-none focus:border-neon-blue appearance-none transition-colors"
                >
                  <option value="all">All Actions</option>
                  {uniqueActions.map(action => (
                    <option key={action} value={action}>{action}</option>
                  ))}
                </select>
              </div>
              <div className="relative group">
                 <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <UserIcon className="h-4 w-4 text-gray-500" />
                </div>
                <select
                  value={userFilter}
                  onChange={(e) => setUserFilter(e.target.value)}
                  className="pl-9 pr-8 py-2 bg-black border border-gray-800 rounded-lg text-white text-sm focus:outline-none focus:border-neon-blue appearance-none transition-colors"
                >
                  <option value="all">All Users</option>
                  {uniqueUsers.map(user => (
                    <option key={user} value={user}>{getFirstName(user)}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#1A1D24] border-b border-gray-800 text-gray-400 text-xs uppercase tracking-wider">
                  <th className="px-6 py-4 font-semibold w-32">User</th>
                  <th className="px-6 py-4 font-semibold w-24">Time</th>
                  <th className="px-6 py-4 font-semibold w-32">Date</th>
                  <th className="px-6 py-4 font-semibold w-48">Action Type</th>
                  <th className="px-6 py-4 font-semibold">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/50">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                       <Activity className="mx-auto h-8 w-8 text-gray-700 mb-3" />
                      {currentBooking.activityLog && currentBooking.activityLog.length > 0
                        ? "No logs match your filters."
                        : "No activity recorded yet."}
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((log) => {
                    const logDate = new Date(log.date);
                    return (
                      <tr key={log.id} className="hover:bg-gray-800/30 transition-colors group">
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className="inline-flex items-center px-2 py-1 rounded text-xs font-medium bg-gray-800 text-gray-300 border border-gray-700 group-hover:border-gray-600 transition-colors">
                            {getFirstName(log.user)}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-gray-300 text-sm font-medium">
                          {logDate.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-gray-400 text-sm">
                          {logDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className="text-neon-blue font-semibold text-sm">
                            {log.action}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-gray-300 text-sm">
                          {log.details ? (
                            <span className="block max-w-3xl whitespace-pre-wrap break-words bg-gray-900/50 px-3 py-1.5 rounded-md border border-gray-800/50 group-hover:bg-gray-900 group-hover:border-gray-700 transition-all cursor-default" title={log.details}>
                              {log.details}
                            </span>
                          ) : (
                            <span className="text-gray-600 italic">No additional details</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          
          {/* Footer Stats */}
          {filteredLogs.length > 0 && (
             <div className="bg-[#151821] border-t border-gray-800/50 px-6 py-3 text-xs text-gray-500 rounded-b-[22px] flex justify-between items-center">
                <span>Showing {filteredLogs.length} entries</span>
                <span>Sorted by newest first</span>
             </div>
          )}
        </div>
      </div>
    </div>
  );
};
