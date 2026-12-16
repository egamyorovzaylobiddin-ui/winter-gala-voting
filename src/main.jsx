
import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import {
  Snowflake, ArrowRight, ShieldCheck, CheckCircle2,
  Crown, Trophy, LogOut, BarChart3, Users, RefreshCw,
  Sparkles, ChevronLeft, Power, Trash2
} from 'lucide-react';
import './style.css';

const URL = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

const supabase = URL && KEY ? createClient(URL, KEY) : null;

const demoCouples = Array.from({ length: 13 }, (_, i) => ({
  id: `demo-${i + 1}`,
  couple_number: i + 1,
  name: `Couple ${String(i + 1).padStart(2, '0')}`,
  partner_one: 'Participant name',
  partner_two: 'Participant name',
  image_url: '',
  active: true
}));

function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [couples, setCouples] = useState(demoCouples);
  const [votes, setVotes] = useState([]);

  const [page, setPage] = useState('home');
  const [fullName, setFullName] = useState('');
  const [selected, setSelected] = useState(null);
  const [myVote, setMyVote] = useState(null);

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [savingCouple, setSavingCouple] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [votingOpen, setVotingOpen] = useState(true);
  const [controlBusy, setControlBusy] = useState(false);

  const isAdmin = !!profile?.is_admin;

  // Restore the existing anonymous account
  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }

    supabase.auth.getSession().then(({ data, error }) => {
      if (error) setError(error.message);
      setSession(data?.session || null);
      setAuthReady(true);
    });

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });

    return () => subscription.unsubscribe();
  }, []);

  // Load profile and previous vote
  useEffect(() => {
    if (session?.user) {
      loadUser(session.user);
    } else if (authReady) {
      setProfile(null);
      setMyVote(null);
    }
  }, [session, authReady]);

  useEffect(() => {
    if (supabase && session) {
      loadCouples();
      loadVotingStatus();
    }
  }, [session]);

  // Keep voting status and this account's vote in sync across all open browsers.
  useEffect(() => {
    if (!supabase) return;
    const timer = setInterval(async () => {
      await loadVotingStatus();
      if (session?.user) await refreshMyVote();
    }, 5000);
    return () => clearInterval(timer);
  }, [session]);

  async function loadUser(user) {
    if (!supabase || !user) return;

    setBusy(true);
    setError('');

    try {
      const { data: existing, error: profileError } =
        await supabase
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .maybeSingle();

      if (profileError) throw profileError;

      let p = existing;

      if (!p) {
        const name =
          user.user_metadata?.full_name ||
          localStorage.getItem('newuu_pending_name') ||
          'Participant';

        const { data, error } = await supabase
          .from('profiles')
          .insert({
            id: user.id,
            full_name: name
          })
          .select()
          .single();

        if (error) throw error;
        p = data;
      }

      setProfile(p);
      setFullName(p.full_name || '');

      localStorage.removeItem('newuu_pending_name');

      const { data: vote, error: voteError } = await supabase
        .from('votes')
        .select('couple_id, created_at')
        .eq('voter_id', user.id)
        .maybeSingle();

      if (voteError) throw voteError;

      setMyVote(vote || null);
      setPage('vote');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function loadVotingStatus() {
    if (!supabase) return;
    const { data, error } = await supabase
      .from('voting_control')
      .select('is_open')
      .eq('id', 1)
      .maybeSingle();

    if (!error && data) setVotingOpen(!!data.is_open);
  }

  async function refreshMyVote() {
    if (!supabase || !session?.user) return;
    const { data, error } = await supabase
      .from('votes')
      .select('couple_id, created_at')
      .eq('voter_id', session.user.id)
      .maybeSingle();

    if (!error) setMyVote(data || null);
  }

  async function loadCouples() {
    if (!supabase) return;

    const { data, error } = await supabase
      .from('couples')
      .select('*')
      .eq('active', true)
      .order('couple_number');

    if (error) {
      setError(error.message);
      return;
    }

    setCouples(data || []);
  }

  // Name-only registration using Anonymous Authentication
  async function register(e) {
    e.preventDefault();

    setError('');
    setMessage('');

    const name = fullName.trim().replace(/\s+/g, ' ');

    if (name.length < 3) {
      setError('Please enter your first name and surname.');
      return;
    }

    if (!supabase) {
      setError('Supabase is not connected. Check your .env file.');
      return;
    }

    if (session?.user) {
      setPage('vote');
      return;
    }

    setBusy(true);
    localStorage.setItem('newuu_pending_name', name);

    const { data, error } = await supabase.auth.signInAnonymously({
      options: {
        data: { full_name: name }
      }
    });

    if (error) {
      setError(error.message);
      setBusy(false);
      return;
    }

    if (data?.session) {
      setSession(data.session);
      // The session listener loads the profile and previous vote.
    }

    setBusy(false);
  }

  // One vote per authenticated account
  async function castVote() {
    if (!selected || !session?.user || myVote || busy) return;

    setBusy(true);
    setError('');
    setMessage('');

    const { data, error } = await supabase.rpc('cast_vote', {
      p_couple_id: selected
    });

    setBusy(false);

    if (error) {
      if (error.message?.toLowerCase().includes('already voted')) {
        setError('You have already voted. Only one vote is allowed.');
        await refreshMyVote();
      } else if (error.message?.toLowerCase().includes('closed')) {
        setVotingOpen(false);
        setError('Voting is currently closed.');
      } else {
        setError(error.message);
      }
      return;
    }

    // Send a Telegram notification after the vote has been saved successfully.
    // Notification failure must not undo or invalidate the student's vote.
    try {
      const { error: notifyError } = await supabase.functions.invoke('notify-vote');

      if (notifyError) {
        console.error('Telegram notification failed:', notifyError);
      }
    } catch (notifyErr) {
      console.error('Telegram notification failed:', notifyErr);
    }

    const savedVote = typeof data === 'string' ? JSON.parse(data) : data;
    setMyVote(savedVote);
    setMessage('Your vote has been successfully recorded.');
    setPage('thanks');
  }

  // Keep the anonymous session when finishing.
  // Do not sign out voters, or they could create another account.
  function finishVoting() {
    setPage('home');
    setSelected(null);
    setMessage('');
    setError('');
  }

  async function adminSignOut() {
    if (!supabase) return;
    await supabase.auth.signOut();
    setProfile(null);
    setMyVote(null);
    setPage('home');
  }

  async function refreshResults() {
    if (!supabase || !isAdmin) return;

    setError('');

    const { data, error } = await supabase
      .from('admin_vote_summary')
      .select('*')
      .order('vote_count', { ascending: false });

    if (error) {
      setError(error.message);
      return;
    }

    setVotes(data || []);
  }

  async function setVotingState(nextOpen) {
    if (!supabase || !isAdmin || controlBusy) return;
    const promptText = nextOpen
      ? 'Open voting again? Students will be able to submit votes.'
      : 'Close voting now? Students will no longer be able to submit votes.';
    if (!window.confirm(promptText)) return;

    setControlBusy(true);
    setError('');
    setMessage('');

    const { error } = await supabase.rpc('admin_set_voting_open', {
      p_is_open: nextOpen
    });

    if (error) {
      setError(error.message);
    } else {
      setVotingOpen(nextOpen);
      setMessage(nextOpen ? 'Voting is now OPEN.' : 'Voting is now CLOSED.');
    }

    setControlBusy(false);
    await loadVotingStatus();
  }

  async function resetAllVotes() {
    if (!supabase || !isAdmin || controlBusy) return;

    const confirmed = window.confirm(
      'DANGER: This will permanently delete ALL votes. Student profiles and couple details will remain. Students who voted before will be able to vote again. Continue?'
    );
    if (!confirmed) return;

    const finalConfirmed = window.confirm(
      'Final confirmation: reset the entire election and set the vote count to zero?'
    );
    if (!finalConfirmed) return;

    setControlBusy(true);
    setError('');
    setMessage('');

    const { error } = await supabase.rpc('admin_reset_votes');

    if (error) {
      setError(error.message);
    } else {
      setVotes([]);
      setMyVote(null);
      setSelected(null);
      setMessage('All votes have been deleted. Every student can vote again.');
      await refreshResults();
    }

    setControlBusy(false);
  }

  function editCouple(id, field, value) {
    setCouples(current =>
      current.map(c =>
        c.id === id ? { ...c, [field]: value } : c
      )
    );
  }

  async function saveCouple(c) {
    if (!supabase || !isAdmin) return;

    setSavingCouple(c.id);
    setError('');
    setMessage('');

    const { error } = await supabase
      .from('couples')
      .update({
        name: c.name,
        partner_one: c.partner_one,
        partner_two: c.partner_two,
        image_url: c.image_url,
        active: c.active
      })
      .eq('id', c.id);

    setSavingCouple(null);

    if (error) setError(error.message);
    else setMessage(`${c.name} saved successfully.`);
  }

  async function uploadCouplePhoto(c, file) {
    if (!file || !supabase || !isAdmin) return;

    if (!file.type.startsWith('image/')) {
      setError('Please select an image.');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError('Image must be smaller than 5 MB.');
      return;
    }

    setSavingCouple(c.id);
    setError('');

    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
    const path = `couple-${c.couple_number}-${Date.now()}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from('couple-photos')
      .upload(path, file, {
        upsert: true,
        contentType: file.type
      });

    if (uploadError) {
      setError(uploadError.message);
      setSavingCouple(null);
      return;
    }

    const { data } = supabase.storage
      .from('couple-photos')
      .getPublicUrl(path);

    const imageUrl = data.publicUrl;

    const { error: saveError } = await supabase
      .from('couples')
      .update({ image_url: imageUrl })
      .eq('id', c.id);

    setSavingCouple(null);

    if (saveError) {
      setError(saveError.message);
    } else {
      editCouple(c.id, 'image_url', imageUrl);
      setMessage(`Photo for ${c.name} uploaded.`);
    }
  }

  useEffect(() => {
    if (page === 'admin' && isAdmin) refreshResults();
  }, [page, isAdmin]);

  const totalVotes = useMemo(
    () => votes.reduce((sum, v) => sum + Number(v.vote_count || 0), 0),
    [votes]
  );

  return (
    <div className="app-shell">

      <div className="snow-layer" aria-hidden="true">
        {Array.from({ length: 38 }, (_, i) => (
          <i key={i} style={{
            left: `${(i * 37) % 100}%`,
            animationDelay: `-${(i * 1.7) % 18}s`,
            animationDuration: `${12 + (i % 9)}s`,
            opacity: 0.25 + (i % 5) * 0.12
          }} />
        ))}
      </div>

      <header className="topbar">
        <div className="brand">
          <img
            src="/newuu-student-council-logo.png"
            alt="New Uzbekistan University Student Council"
          />
        </div>
        <div className="event-pill">
          <Snowflake size={14} /> WINTER GALA 2026
        </div>
      </header>

      <main>

        {page === 'home' && (
          <section className="hero">
            <div className="eyebrow">
              <span /> AN EVENING OF ELEGANCE <span />
            </div>
            <div className="overline">NEWUU PRESENTS</div>
            <h1>Winter <em>Gala</em></h1>
            <div className="gold-rule"><Sparkles size={17} /></div>
            <p className="hero-sub">MR & MS NEWUU VOTING</p>
            <p className="intro">
              Celebrate the magic of Winter Gala.
              Meet the nominees, choose your favourite couple,
              and make your vote count.
            </p>
            <button
              className="primary-btn"
              onClick={() => setPage(session ? 'vote' : 'register')}
            >
              Enter voting <ArrowRight size={18} />
            </button>
            <div className="hero-foot">
              <span><ShieldCheck size={15} /> One account · One vote</span>
              <span><Snowflake size={15} /> Make the moment magical</span>
            </div>
          </section>
        )}

        {page === 'register' && (
          <section className="panel narrow">
            <button className="back" onClick={() => setPage('home')}>
              <ChevronLeft size={16} /> Back
            </button>

            <div className="panel-icon"><ShieldCheck /></div>
            <div className="overline">WELCOME TO THE GALA</div>
            <h2>Join the <em>voting</em></h2>
            <p className="muted">
              Enter your first name and surname to continue.
            </p>

            <form onSubmit={register} className="form">
              <label>
                Full name
                <input
                  value={fullName}
                  onChange={e => setFullName(e.target.value)}
                  placeholder="First name and surname"
                  autoComplete="name"
                  maxLength={100}
                  required
                />
              </label>

              <button className="primary-btn full" disabled={busy}>
                {busy ? 'Preparing your account…' : 'Continue'}
                <ArrowRight size={18} />
              </button>
            </form>

            <Notice error={error} message={message} />

            <p className="tiny">
              No email required. Your browser keeps your voting session.
              One account can submit only one vote.
            </p>
          </section>
        )}

        {page === 'vote' && (
          <section className="vote-section">
            <div className="overline">THE MOMENT IS YOURS</div>
            <h2>Choose your <em>favourite</em></h2>
            <p className="muted">
              Select one couple. Your vote cannot be changed.
            </p>

            {!votingOpen && (
              <div className="notice error">
                Voting is currently closed. Please wait for the administrator to reopen it.
              </div>
            )}

            <div className="vote-ribbon">
              <ShieldCheck size={16} />
              ONE ACCOUNT · ONE VOTE
            </div>

            {busy && !profile ? (
              <p className="muted">Preparing your account…</p>
            ) : myVote ? (
              <div className="already">
                <CheckCircle2 />
                <h3>Your vote is already in!</h3>
                <p>
                  Thank you for participating in Mr & Ms NewUU Voting.
                  Your vote has already been recorded.
                </p>
              </div>
            ) : (
              <>
                <div className="couple-grid">
                  {couples.map((c, i) => (
                    <button
                      key={c.id}
                      className={`couple-card ${
                        selected === c.id ? 'chosen' : ''
                      }`}
                      onClick={() => setSelected(c.id)}
                    >
                      <div className="couple-photo">
                        {c.image_url ? (
                          <img src={c.image_url} alt={c.name} />
                        ) : (
                          <div className="photo-placeholder">
                            <span>W</span>
                            <small>WINTER GALA</small>
                          </div>
                        )}

                        <span className="couple-number">
                          {String(i + 1).padStart(2, '0')}
                        </span>

                        {selected === c.id && (
                          <span className="selected-check">
                            <CheckCircle2 size={19} />
                          </span>
                        )}
                      </div>

                      <div className="couple-info">
                        <b>{c.name}</b>
                        <span>
                          {c.partner_one || 'Partner 1'}
                          {' '}<i>&</i>{' '}
                          {c.partner_two || 'Partner 2'}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>

                <div className="vote-action">
                  <Notice error={error} message={message} />
                  <button
                    className="primary-btn"
                    disabled={!selected || busy || !votingOpen}
                    onClick={castVote}
                  >
                    {busy ? 'Submitting…' : 'Confirm my vote'}
                    <ArrowRight size={18} />
                  </button>
                  <p className="tiny">
                    Please check your selection. Voting is final.
                  </p>
                </div>
              </>
            )}
          </section>
        )}

        {page === 'thanks' && (
          <section className="panel narrow success-panel">
            <div className="success-seal">
              <CheckCircle2 size={38} />
            </div>
            <div className="overline">YOUR VOICE HAS BEEN HEARD</div>
            <h2>Thank <em>you!</em></h2>
            <p className="muted">
              Your vote has been successfully recorded.
            </p>
            <div className="gold-rule"><Sparkles size={17} /></div>
            <p className="tiny">Enjoy the magic of Winter Gala.</p>
            <button className="outline-btn" onClick={finishVoting}>
              Finish
            </button>
          </section>
        )}

        {page === 'manage' && isAdmin && (
          <section className="admin-section">
            <div className="admin-head">
              <div>
                <div className="overline">COUPLE SETUP</div>
                <h2>Edit <em>participants</em></h2>
              </div>
              <button className="outline-btn" onClick={() => setPage('admin')}>
                <ChevronLeft size={15} /> Dashboard
              </button>
            </div>

            <p className="muted">
              Add each couple's names and upload their photo.
            </p>

            <Notice error={error} message={message} />

            <div className="manage-grid">
              {couples.map((c, i) => (
                <div className="manage-card" key={c.id}>
                  <div className="manage-card-head">
                    <b>COUPLE {String(i + 1).padStart(2, '0')}</b>
                    <span>{c.image_url ? 'PHOTO ADDED' : 'PHOTO NEEDED'}</span>
                  </div>

                  <div className="manage-preview">
                    {c.image_url ? (
                      <img src={c.image_url} alt={c.name} />
                    ) : (
                      <div className="photo-placeholder">
                        <span>W</span>
                        <small>ADD COUPLE PHOTO</small>
                      </div>
                    )}
                  </div>

                  <label>
                    Display title
                    <input
                      value={c.name || ''}
                      onChange={e => editCouple(c.id, 'name', e.target.value)}
                    />
                  </label>

                  <label>
                    First participant
                    <input
                      value={c.partner_one || ''}
                      onChange={e => editCouple(c.id, 'partner_one', e.target.value)}
                    />
                  </label>

                  <label>
                    Second participant
                    <input
                      value={c.partner_two || ''}
                      onChange={e => editCouple(c.id, 'partner_two', e.target.value)}
                    />
                  </label>

                  <label className="upload-label">
                    Couple photo
                    <input
                      type="file"
                      accept="image/*"
                      onChange={e =>
                        uploadCouplePhoto(c, e.target.files?.[0])
                      }
                    />
                  </label>

                  <button
                    className="primary-btn full"
                    disabled={savingCouple === c.id}
                    onClick={() => saveCouple(c)}
                  >
                    {savingCouple === c.id ? 'Saving…' : 'Save couple details'}
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {page === 'admin' && isAdmin && (
          <section className="admin-section">
            <div className="admin-head">
              <div>
                <div className="overline">PRIVATE CONTROL ROOM</div>
                <h2>Voting <em>overview</em></h2>
              </div>

              <div className="admin-actions">
                <button
                  className="outline-btn"
                  onClick={() => setPage('manage')}
                >
                  <Users size={15} /> Manage couples
                </button>
                <button className="outline-btn" onClick={refreshResults}>
                  <RefreshCw size={15} /> Refresh
                </button>
              </div>
            </div>

            <div className="results-card" style={{ marginBottom: 24 }}>
              <div className="results-title">
                <h3>Voting controls</h3>
                <span>{votingOpen ? 'VOTING OPEN' : 'VOTING CLOSED'}</span>
              </div>
              <p className="muted">
                Control whether students can submit votes. Resetting deletes every vote but keeps student accounts and couple information.
              </p>
              <div className="admin-actions" style={{ flexWrap: 'wrap', gap: 12 }}>
                <button
                  className="outline-btn"
                  disabled={controlBusy}
                  onClick={() => setVotingState(!votingOpen)}
                >
                  <Power size={16} />
                  {controlBusy ? 'Please wait…' : votingOpen ? 'Close voting' : 'Open voting'}
                </button>
                <button
                  className="outline-btn"
                  disabled={controlBusy}
                  onClick={resetAllVotes}
                  style={{ borderColor: '#b94a48', color: '#b94a48' }}
                >
                  <Trash2 size={16} /> Reset ALL votes to zero
                </button>
              </div>
            </div>

            <div className="stats">
              <div className="stat">
                <Users />
                <span>Total votes</span>
                <b>{totalVotes}</b>
              </div>
              <div className="stat">
                <Trophy />
                <span>Leading couple</span>
                <b className="leader-stat">{votes[0]?.name || '—'}</b>
              </div>
              <div className="stat">
                <BarChart3 />
                <span>Couples</span>
                <b>{couples.length}</b>
              </div>
            </div>

            <div className="results-card">
              <div className="results-title">
                <h3>Live leaderboard</h3>
                <span>LIVE RESULTS</span>
              </div>

              {votes.length ? votes.map((v, i) => (
                <div className="result-row" key={v.couple_id}>
                  <span className="rank">
                    {i === 0 ? <Crown size={17} /> : String(i + 1).padStart(2, '0')}
                  </span>
                  <div className="result-main">
                    <b>{v.name}</b>
                    <div className="bar">
                      <i style={{
                        width: `${totalVotes
                          ? Number(v.vote_count) / totalVotes * 100
                          : 0}%`
                      }} />
                    </div>
                  </div>
                  <strong>{v.vote_count}</strong>
                </div>
              )) : (
                <p className="muted">No votes yet.</p>
              )}
            </div>

            <Notice error={error} message={message} />

            <button className="outline-btn" onClick={adminSignOut}>
              <LogOut size={16} /> Admin sign out
            </button>
          </section>
        )}

        {page === 'admin' && !isAdmin && (
          <section className="panel narrow">
            <h2>Admin <em>access</em></h2>
            <p className="muted">
              This account does not have administrator permissions.
            </p>
            <button className="outline-btn" onClick={() => setPage('vote')}>
              Back to voting
            </button>
          </section>
        )}

      </main>

      <footer>
        <div className="footer-line" />
        <b>NEWUU <span>WINTER GALA</span></b>
        <small>AN EVENING TO REMEMBER · STUDENT COUNCIL</small>

        <div className="footer-links">
          {session && (
            <button onClick={() => setPage('vote')}>Voting</button>
          )}
          {isAdmin && (
            <button onClick={() => setPage('admin')}>Admin dashboard</button>
          )}
          {isAdmin && (
            <button onClick={() => setPage('manage')}>Manage couples</button>
          )}
        </div>

        <small className="copyright">
          © 2026 New Uzbekistan University Student Council
        </small>
      </footer>

      {!supabase && (
        <div className="demo-banner">
          Supabase connection missing · Check your .env configuration
        </div>
      )}
    </div>
  );
}

function Notice({ error, message }) {
  return (
    <>
      {error && <div className="notice error">{error}</div>}
      {message && <div className="notice success">{message}</div>}
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
