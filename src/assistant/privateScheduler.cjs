const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { validRepeat, nextOccurrence, zoneOK, wallTime } = require('./schedulerClock.mjs');

const MAX_JOBS = 200;
const MAX_FILE_BYTES = 256 * 1024;
const MAX_DELAY = 366 * 24 * 60 * 60 * 1000;
const DAY_CLOCK = /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/;
const JOB_ID = /^[a-zA-Z0-9_-]{1,100}$/;
const MAX_TIMESTAMP = 8_640_000_000_000_000;
const actions = ['brief', 'wrap', 'review-inbox'];
const validSteps = steps => Array.isArray(steps) && steps.length > 0 && steps.length <= actions.length &&
  steps.every(step => actions.includes(step)) && new Set(steps).size === steps.length;
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isTime = value => Number.isSafeInteger(value) && value >= 0 && value <= MAX_TIMESTAMP;
const isId = value => typeof value === 'string' && JOB_ID.test(value);
const titleOK = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 140;

function schedulerError(code, message) {
  return Object.assign(new Error(message), { code });
}

function unavailable() {
  return schedulerError('SCHEDULER_UNAVAILABLE', 'Private scheduler storage or clock is unavailable.');
}

function validQuietHours(value) {
  return value === null || (isObject(value) && typeof value.start === 'string' && DAY_CLOCK.test(value.start) &&
    typeof value.end === 'string' && DAY_CLOCK.test(value.end) && value.start !== value.end && (value.zone === undefined || zoneOK(value.zone)));
}

function inQuietHours(hours, now) {
  if (!hours) return false;
  const date = new Date(hours.zone ? wallTime(now, hours.zone) : now);
  const local = String(hours.zone ? date.getUTCHours() : date.getHours()).padStart(2, '0') + ':' + String(hours.zone ? date.getUTCMinutes() : date.getMinutes()).padStart(2, '0');
  return hours.start < hours.end ? local >= hours.start && local < hours.end : local >= hours.start || local < hours.end;
}

function validJob(job) {
  return isObject(job) && isId(job.id) && titleOK(job.title) && isTime(job.dueAt) &&
    (job.repeat === undefined || validRepeat(job.repeat)) &&
    (job.steps === undefined || validSteps(job.steps)) &&
    (job.snoozed === undefined || (job.snoozed === true && job.status === 'completed')) &&
    (job.status === 'queued' && job.finishedAt === null ||
     job.status === 'completed' && isTime(job.finishedAt) && job.finishedAt >= job.dueAt ||
     job.status === 'cancelled' && isTime(job.finishedAt));
}

function readState(file) {
  let fd;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0));
  } catch (error) {
    if (error.code === 'ENOENT') return { version: 1, paused: false, jobs: [], quietHours: null };
    throw unavailable();
  }
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) throw unavailable();
    const state = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(fd)));
    if (!isObject(state) || state.version !== 1 || typeof state.paused !== 'boolean' ||
        !validQuietHours(state.quietHours) || !Array.isArray(state.jobs) || state.jobs.length > MAX_JOBS ||
        !state.jobs.every(validJob) || new Set(state.jobs.map(job => job.id)).size !== state.jobs.length) {
      throw unavailable();
    }
    return { version: 1, ...publicState(state) };
  } catch {
    throw unavailable();
  } finally {
    try { fs.closeSync(fd); } catch { /* read has already completed */ }
  }
}

function writeState(file, state) {
  const dir = path.dirname(file);
  const temporary = path.join(dir, '.advis-scheduler-' + randomUUID() + '.tmp');
  let fd;
  let created = false;
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fd = fs.openSync(temporary, 'wx', 0o600);
    created = true;
    fs.writeFileSync(fd, JSON.stringify(state), 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
    fs.renameSync(temporary, file);
    created = false;
  } catch {
    throw unavailable();
  } finally {
    if (fd !== undefined) { try { fs.closeSync(fd); } catch { /* preserve write failure */ } }
    if (created) { try { fs.unlinkSync(temporary); } catch { /* preserve write failure */ } }
  }
  // Request durability of the replacement on filesystems that support directory fsync.
  // Once renamed the commit succeeded, so a platform-specific sync failure must not invite a retry.
  let directoryFd;
  try {
    directoryFd = fs.openSync(dir, 'r');
    fs.fsyncSync(directoryFd);
  } catch { /* not supported by every platform/filesystem */ }
  finally {
    if (directoryFd !== undefined) { try { fs.closeSync(directoryFd); } catch { /* already committed */ } }
  }
}

function publicState(state) {
  return {
    paused: state.paused,
    jobs: state.jobs.map(({ id, title, dueAt, status, finishedAt, repeat, steps, snoozed }) => ({
      id, title, dueAt, status, finishedAt, ...(repeat && { repeat: { frequency: repeat.frequency, zone: repeat.zone, anchor: repeat.anchor, ...(repeat.frequency === 'interval' && { days: repeat.days }) } }),
      ...(steps && { steps: [...steps] }), ...(snoozed && { snoozed }),
    })),
    quietHours: state.quietHours && { start: state.quietHours.start, end: state.quietHours.end, ...(state.quietHours.zone && { zone: state.quietHours.zone }) },
  };
}

function completeEligible(state, now) {
  if (state.paused || inQuietHours(state.quietHours, now)) return false;
  let changed = false;
  const nextJobs = [];
  for (const job of state.jobs) {
    if (job.status !== 'queued' || job.dueAt > now) continue;
    job.status = 'completed';
    job.finishedAt = now;
    if (job.repeat && now < Date.UTC(9998, 0, 1)) {
      nextJobs.push({ ...job, id: randomUUID(), dueAt: nextOccurrence(job.repeat, now), status: 'queued', finishedAt: null });
    }
    changed = true;
  }
  if (nextJobs.length) {
    state.jobs.push(...nextJobs);
    if (state.jobs.length > MAX_JOBS) {
      const discard = new Set(state.jobs.filter(job => job.status !== 'queued').sort((a, b) => a.finishedAt - b.finishedAt)
        .slice(0, state.jobs.length - MAX_JOBS).map(job => job.id));
      state.jobs = state.jobs.filter(job => !discard.has(job.id));
    }
  }
  return changed;
}

function makeRoom(state, preserveId) {
  if (state.jobs.length < MAX_JOBS) return;
  const oldest = state.jobs.reduce((candidate, job, index, jobs) =>
    job.id !== preserveId && job.finishedAt !== null &&
      (candidate < 0 || job.finishedAt < jobs[candidate].finishedAt) ? index : candidate, -1);
  if (oldest < 0) throw schedulerError('QUEUE_FULL', 'Cancel a queued job before adding another.');
  state.jobs.splice(oldest, 1);
}

/** One writer process per file. Completing a job records an inbox receipt only. */
function createPrivateScheduler({ file, now = Date.now }) {
  if (typeof file !== 'string' || !file.trim() || typeof now !== 'function') {
    throw schedulerError('INVALID_INPUT', 'A scheduler file and clock are required.');
  }
  const filename = path.resolve(file);
  const snapshot = () => publicState(readState(filename));
  function mutate(change) {
    let time;
    try { time = now(); } catch { throw unavailable(); }
    if (!isTime(time)) throw unavailable();
    const state = readState(filename);
    if (change(state, time)) writeState(filename, state);
    return publicState(state);
  }
  return {
    snapshot,
    schedule(input) {
      const title = typeof input?.title === 'string' ? input.title.trim() : null;
      const dueAt = input?.dueAt;
      if (!titleOK(title) || !isTime(dueAt)) {
        throw schedulerError('INVALID_INPUT', 'Enter a title of up to 140 characters and a valid due time.');
      }
      const repeat = input.repeat == null ? undefined : { frequency: input.repeat.frequency, zone: input.repeat.zone, days: input.repeat.days, anchor: dueAt };
      const steps = input.steps;
      if (repeat && !validRepeat(repeat)) throw schedulerError('INVALID_INPUT', 'Choose a valid repeat rule and time zone.');
      if (steps !== undefined && !validSteps(steps)) throw schedulerError('INVALID_INPUT', 'Choose unique supported routine steps.');
      return mutate((state, time) => {
        if (dueAt < time || dueAt - time > MAX_DELAY) {
          throw schedulerError('INVALID_INPUT', 'Choose a due time within the next year.');
        }
        makeRoom(state);
        const firstDue = repeat?.frequency === 'weekdays' ? nextOccurrence(repeat, dueAt - 1000) : dueAt;
        state.jobs.push({ id: randomUUID(), title, dueAt: firstDue, status: 'queued', finishedAt: null, repeat, steps });
        return true;
      });
    },
    cancel(id) {
      if (!isId(id)) throw schedulerError('INVALID_INPUT', 'Choose a valid job.');
      return mutate((state, time) => {
        const job = state.jobs.find(value => value.id === id);
        if (!job) throw schedulerError('JOB_NOT_FOUND', 'That job was not found.');
        if (job.status !== 'queued') throw schedulerError('JOB_NOT_QUEUED', 'Only queued jobs can be cancelled.');
        job.status = 'cancelled';
        job.finishedAt = time;
        return true;
      });
    },
    snooze(id) {
      if (!isId(id)) throw schedulerError('INVALID_INPUT', 'Choose a valid job.');
      return mutate((state, time) => {
        const job = state.jobs.find(value => value.id === id);
        if (!job) throw schedulerError('JOB_NOT_FOUND', 'That job was not found.');
        if (job.status !== 'completed') throw schedulerError('JOB_NOT_RECORDED', 'Only recorded inbox items can be snoozed.');
        if (job.snoozed) return false; // An ambiguous retry does not create a second copy.
        const dueAt = time + 10 * 60_000;
        if (!isTime(dueAt)) throw unavailable();
        makeRoom(state, id);
        job.snoozed = true;
        state.jobs.push({ id: randomUUID(), title: job.title, dueAt, status: 'queued', finishedAt: null, steps: job.steps });
        return true;
      });
    },
    setPaused(paused) {
      if (typeof paused !== 'boolean') throw schedulerError('INVALID_INPUT', 'Choose whether the scheduler is paused.');
      return mutate((state, time) => {
        const changed = state.paused !== paused;
        state.paused = paused;
        return completeEligible(state, time) || changed;
      });
    },
    setQuietHours(hours) {
      if (!validQuietHours(hours)) {
        throw schedulerError('INVALID_INPUT', 'Use distinct start and end times in 24-hour HH:MM format.');
      }
      return mutate(state => {
        if (hours === null ? state.quietHours === null :
          state.quietHours?.start === hours.start && state.quietHours?.end === hours.end && state.quietHours?.zone === hours.zone) return false;
        state.quietHours = hours && { start: hours.start, end: hours.end, ...(hours.zone && { zone: hours.zone }) };
        return true;
      });
    },
    tick() {
      return mutate(completeEligible);
    },
  };
}

module.exports = { createPrivateScheduler };
