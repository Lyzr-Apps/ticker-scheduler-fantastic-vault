'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import {
  getSchedule,
  getScheduleLogs,
  pauseSchedule,
  resumeSchedule,
  triggerScheduleNow,
  cronToHuman,
  type Schedule,
  type ExecutionLog,
} from '@/lib/scheduler'
import { LineChart, Line, ResponsiveContainer, YAxis } from 'recharts'
import {
  FiActivity,
  FiTrendingUp,
  FiTrendingDown,
  FiMinus,
  FiRefreshCw,
  FiPlus,
  FiX,
  FiClock,
  FiPlay,
  FiPause,
  FiZap,
  FiMenu,
  FiAlertCircle,
  FiCheckCircle,
  FiXCircle,
  FiChevronDown,
  FiChevronUp,
} from 'react-icons/fi'
import {
  RiPulseLine,
  RiStockLine,
} from 'react-icons/ri'

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const AGENT_ID = '698ef4290ffe304152277b01'
const SCHEDULE_ID = '698ef434399dfadeac3744ec'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface StockData {
  symbol: string
  company_name: string
  current_price: number
  price_change: number
  percent_change: number
  day_high: number
  day_low: number
  volume: string
  trend: string
}

// ---------------------------------------------------------------------------
// Sample data
// ---------------------------------------------------------------------------

const SAMPLE_STOCKS: StockData[] = [
  { symbol: 'AAPL', company_name: 'Apple Inc.', current_price: 189.84, price_change: 2.45, percent_change: 1.31, day_high: 191.20, day_low: 186.50, volume: '54.3M', trend: 'bullish' },
  { symbol: 'GOOGL', company_name: 'Alphabet Inc.', current_price: 141.56, price_change: -1.23, percent_change: -0.86, day_high: 143.80, day_low: 140.10, volume: '28.1M', trend: 'bearish' },
  { symbol: 'MSFT', company_name: 'Microsoft Corp.', current_price: 420.72, price_change: 5.18, percent_change: 1.25, day_high: 422.50, day_low: 414.90, volume: '22.7M', trend: 'bullish' },
  { symbol: 'AMZN', company_name: 'Amazon.com Inc.', current_price: 185.60, price_change: 0.34, percent_change: 0.18, day_high: 187.20, day_low: 184.05, volume: '41.5M', trend: 'neutral' },
  { symbol: 'TSLA', company_name: 'Tesla Inc.', current_price: 248.42, price_change: -4.56, percent_change: -1.80, day_high: 254.10, day_low: 246.80, volume: '98.2M', trend: 'bearish' },
]

const SAMPLE_SUMMARY = 'Markets are mixed with tech stocks showing divergence. The S&P 500 is up 0.3% while the Nasdaq is relatively flat. Trading volume is moderate with investors awaiting the upcoming Fed meeting minutes.'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function generateSparkline(currentPrice: number, change: number): { v: number }[] {
  const points: { v: number }[] = []
  const basePrice = currentPrice - change
  for (let i = 0; i < 24; i++) {
    const progress = i / 23
    const noise = (Math.random() - 0.5) * Math.abs(change || 1) * 0.5
    points.push({ v: basePrice + change * progress + noise })
  }
  points[points.length - 1] = { v: currentPrice }
  return points
}

function formatPrice(n: number | undefined | null): string {
  if (n == null || isNaN(n)) return '$0.00'
  return '$' + n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

function formatChange(n: number | undefined | null): string {
  if (n == null || isNaN(n)) return '$0.00'
  const sign = n >= 0 ? '+' : ''
  return sign + '$' + Math.abs(n).toFixed(2)
}

function formatPct(n: number | undefined | null): string {
  if (n == null || isNaN(n)) return '0.00%'
  const sign = n >= 0 ? '+' : ''
  return sign + n.toFixed(2) + '%'
}

function isMarketOpen(): boolean {
  const now = new Date()
  const et = new Date(now.toLocaleString('en-US', { timeZone: 'America/New_York' }))
  const h = et.getHours()
  const m = et.getMinutes()
  const day = et.getDay()
  if (day === 0 || day === 6) return false
  const mins = h * 60 + m
  return mins >= 570 && mins < 960
}

function formatTimestamp(ts: string | null | undefined): string {
  if (!ts) return '--'
  try {
    const d = new Date(ts)
    if (isNaN(d.getTime())) return ts
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
  } catch {
    return ts
  }
}

function parseAgentResponse(result: any): { stocks: StockData[]; market_summary: string; last_updated: string } {
  let parsed = result?.response?.result
  if (!parsed) {
    return { stocks: [], market_summary: '', last_updated: '' }
  }
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed)
    } catch {
      const jsonMatch = parsed.match(/```(?:json)?\s*([\s\S]*?)```/)
      if (jsonMatch) {
        try {
          parsed = JSON.parse(jsonMatch[1].trim())
        } catch {
          return { stocks: [], market_summary: parsed, last_updated: '' }
        }
      } else {
        return { stocks: [], market_summary: parsed, last_updated: '' }
      }
    }
  }
  const stocks = Array.isArray(parsed?.stocks) ? parsed.stocks : []
  const market_summary = parsed?.market_summary ?? ''
  const last_updated = parsed?.last_updated ?? ''
  return { stocks, market_summary, last_updated }
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-1">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### ')) return <h4 key={i} className="font-semibold text-sm mt-2 mb-1">{line.slice(4)}</h4>
        if (line.startsWith('## ')) return <h3 key={i} className="font-semibold text-base mt-2 mb-1">{line.slice(3)}</h3>
        if (line.startsWith('# ')) return <h2 key={i} className="font-bold text-lg mt-3 mb-1">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* ')) return <li key={i} className="ml-4 list-disc text-sm">{formatInline(line.slice(2))}</li>
        if (/^\d+\.\s/.test(line)) return <li key={i} className="ml-4 list-decimal text-sm">{formatInline(line.replace(/^\d+\.\s/, ''))}</li>
        if (!line.trim()) return <div key={i} className="h-1" />
        return <p key={i} className="text-sm">{formatInline(line)}</p>
      })}
    </div>
  )
}

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? <strong key={i} className="font-semibold">{part}</strong> : part
  )
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function StockCard({ stock, sparklineData }: { stock: StockData; sparklineData: { v: number }[] }) {
  const isPositive = (stock?.price_change ?? 0) >= 0
  const trendLower = (stock?.trend ?? '').toLowerCase()
  const isNeutralTrend = trendLower === 'neutral'
  const isBullish = trendLower === 'bullish'

  const dayHigh = stock?.day_high ?? 0
  const dayLow = stock?.day_low ?? 0
  const currentPrice = stock?.current_price ?? 0
  const range = dayHigh - dayLow
  const pos = range > 0 ? ((currentPrice - dayLow) / range) * 100 : 50

  const lineColor = isPositive ? 'hsl(160, 70%, 50%)' : 'hsl(0, 75%, 55%)'

  return (
    <div className="bg-card border border-border rounded-sm p-3 flex flex-col gap-2 hover:border-primary/40 transition-colors duration-200">
      <div className="flex items-start justify-between">
        <div className="min-w-0">
          <div className="font-mono text-base font-semibold tracking-tight">{stock?.symbol ?? 'N/A'}</div>
          <div className="text-xs text-muted-foreground truncate max-w-[140px]">{stock?.company_name ?? ''}</div>
        </div>
        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm text-[10px] font-medium uppercase tracking-wide shrink-0 ${isBullish ? 'bg-accent/15 text-accent' : isNeutralTrend ? 'bg-muted text-muted-foreground' : 'bg-destructive/15 text-destructive'}`}>
          {isBullish ? <FiTrendingUp size={10} /> : isNeutralTrend ? <FiMinus size={10} /> : <FiTrendingDown size={10} />}
          {stock?.trend ?? 'n/a'}
        </span>
      </div>

      <div className="flex items-end justify-between">
        <div>
          <div className="font-mono text-xl font-semibold">{formatPrice(currentPrice)}</div>
          <div className={`flex items-center gap-1 text-xs font-mono ${isPositive ? 'text-accent' : 'text-destructive'}`}>
            {isPositive ? <FiTrendingUp size={11} /> : <FiTrendingDown size={11} />}
            <span>{formatChange(stock?.price_change)}</span>
            <span className={`ml-1 px-1 py-px rounded-sm text-[10px] font-medium ${isPositive ? 'bg-accent/15' : 'bg-destructive/15'}`}>
              {formatPct(stock?.percent_change)}
            </span>
          </div>
        </div>
        <div className="w-[80px] h-[40px]">
          {Array.isArray(sparklineData) && sparklineData.length > 0 && (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={sparklineData}>
                <YAxis domain={['dataMin', 'dataMax']} hide />
                <Line type="monotone" dataKey="v" stroke={lineColor} strokeWidth={1.5} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between text-[10px] text-muted-foreground font-mono">
          <span>{formatPrice(dayLow)}</span>
          <span className="text-muted-foreground/60">Day Range</span>
          <span>{formatPrice(dayHigh)}</span>
        </div>
        <div className="relative h-1 rounded-sm bg-muted overflow-hidden">
          <div className="absolute left-0 top-0 h-full rounded-sm bg-primary transition-all duration-300" style={{ width: `${Math.min(100, Math.max(0, pos))}%` }} />
        </div>
      </div>

      <div className="text-[10px] text-muted-foreground">
        <span>Vol: {stock?.volume ?? '--'}</span>
      </div>
    </div>
  )
}

function SkeletonCard() {
  return (
    <div className="bg-card border border-border rounded-sm p-3 animate-pulse space-y-3">
      <div className="flex justify-between">
        <div className="space-y-1">
          <div className="h-4 w-16 bg-muted rounded-sm" />
          <div className="h-3 w-24 bg-muted rounded-sm" />
        </div>
        <div className="h-4 w-14 bg-muted rounded-sm" />
      </div>
      <div className="space-y-1">
        <div className="h-6 w-24 bg-muted rounded-sm" />
        <div className="h-3 w-20 bg-muted rounded-sm" />
      </div>
      <div className="h-1 w-full bg-muted rounded-sm" />
      <div className="h-3 w-16 bg-muted rounded-sm" />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main Page
// ---------------------------------------------------------------------------

export default function Page() {
  const [watchlist, setWatchlist] = useState<string[]>(['AAPL', 'GOOGL', 'MSFT', 'AMZN', 'TSLA'])
  const [stocks, setStocks] = useState<StockData[]>([])
  const [sparklines, setSparklines] = useState<Record<string, { v: number }[]>>({})
  const [marketSummary, setMarketSummary] = useState<string>('')
  const [lastUpdated, setLastUpdated] = useState<string>('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [newSymbol, setNewSymbol] = useState('')
  const [refreshInterval, setRefreshInterval] = useState(5)
  const [countdown, setCountdown] = useState(300)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [scheduleInfo, setScheduleInfo] = useState<Schedule | null>(null)
  const [executionLogs, setExecutionLogs] = useState<ExecutionLog[]>([])
  const [scheduleLoading, setScheduleLoading] = useState(false)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)
  const [sampleMode, setSampleMode] = useState(false)
  const [marketOpen, setMarketOpen] = useState(false)
  const [scheduleExpanded, setScheduleExpanded] = useState(true)

  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const refreshRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const errorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mountedRef = useRef(true)

  const showError = useCallback((msg: string) => {
    setError(msg)
    if (errorTimerRef.current) clearTimeout(errorTimerRef.current)
    errorTimerRef.current = setTimeout(() => setError(null), 10000)
  }, [])

  const fetchStockData = useCallback(async (symbols: string[]) => {
    if (symbols.length === 0) return
    setLoading(true)
    setError(null)
    setActiveAgentId(AGENT_ID)
    try {
      const message = `Fetch current stock prices for the following watchlist: ${symbols.join(', ')}. Provide current prices, changes, percentages, day high/low, volume, and trend for each. Return as JSON with fields: stocks (array of { symbol, company_name, current_price, price_change, percent_change, day_high, day_low, volume, trend }), market_summary (string), last_updated (string).`
      const result = await callAIAgent(message, AGENT_ID)
      if (!mountedRef.current) return

      if (result.success) {
        const data = parseAgentResponse(result)
        if (Array.isArray(data.stocks) && data.stocks.length > 0) {
          setStocks(data.stocks)
          const newSparklines: Record<string, { v: number }[]> = {}
          data.stocks.forEach((s: StockData) => {
            if (s?.symbol) {
              newSparklines[s.symbol] = generateSparkline(s.current_price ?? 0, s.price_change ?? 0)
            }
          })
          setSparklines(newSparklines)
        }
        if (data.market_summary) setMarketSummary(data.market_summary)
        setLastUpdated(data.last_updated || new Date().toISOString())
      } else {
        showError(result?.error ?? 'Failed to fetch stock data')
      }
    } catch (e) {
      if (mountedRef.current) {
        showError(e instanceof Error ? e.message : 'Network error')
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false)
        setActiveAgentId(null)
        setCountdown(refreshInterval * 60)
      }
    }
  }, [refreshInterval, showError])

  const fetchScheduleInfo = useCallback(async () => {
    setScheduleLoading(true)
    try {
      const res = await getSchedule(SCHEDULE_ID)
      if (res.success && res.schedule) setScheduleInfo(res.schedule)
    } catch {
      // silent
    }
    try {
      const logsRes = await getScheduleLogs(SCHEDULE_ID, { limit: 5 })
      if (logsRes.success && Array.isArray(logsRes.executions)) setExecutionLogs(logsRes.executions)
    } catch {
      // silent
    }
    setScheduleLoading(false)
  }, [])

  const handleToggleSchedule = async () => {
    if (!scheduleInfo) return
    setScheduleLoading(true)
    try {
      if (scheduleInfo.is_active) {
        await pauseSchedule(SCHEDULE_ID)
      } else {
        await resumeSchedule(SCHEDULE_ID)
      }
      await fetchScheduleInfo()
    } catch {
      showError('Failed to toggle schedule')
    } finally {
      setScheduleLoading(false)
    }
  }

  const handleTriggerNow = async () => {
    setScheduleLoading(true)
    try {
      await triggerScheduleNow(SCHEDULE_ID)
      setTimeout(() => fetchScheduleInfo(), 3000)
    } catch {
      showError('Failed to trigger schedule')
    } finally {
      setScheduleLoading(false)
    }
  }

  const handleAddStock = () => {
    const sym = newSymbol.trim().toUpperCase()
    if (!sym || sym.length > 5 || sym.length < 1) return
    if (watchlist.includes(sym)) return
    const newList = [...watchlist, sym]
    setWatchlist(newList)
    setNewSymbol('')
    fetchStockData(newList)
  }

  const handleRemoveStock = (sym: string) => {
    const newList = watchlist.filter(s => s !== sym)
    setWatchlist(newList)
    setStocks(prev => prev.filter(s => s?.symbol !== sym))
  }

  // Market open check
  useEffect(() => {
    setMarketOpen(isMarketOpen())
    const id = setInterval(() => setMarketOpen(isMarketOpen()), 60000)
    return () => clearInterval(id)
  }, [])

  // Initial fetch
  useEffect(() => {
    mountedRef.current = true
    fetchStockData(watchlist)
    fetchScheduleInfo()
    return () => {
      mountedRef.current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Countdown timer
  useEffect(() => {
    if (countdownRef.current) clearInterval(countdownRef.current)
    countdownRef.current = setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) return refreshInterval * 60
        return prev - 1
      })
    }, 1000)
    return () => {
      if (countdownRef.current) clearInterval(countdownRef.current)
    }
  }, [refreshInterval])

  // Auto-refresh
  useEffect(() => {
    if (refreshRef.current) clearInterval(refreshRef.current)
    refreshRef.current = setInterval(() => {
      fetchStockData(watchlist)
    }, refreshInterval * 60 * 1000)
    return () => {
      if (refreshRef.current) clearInterval(refreshRef.current)
    }
  }, [refreshInterval, watchlist, fetchStockData])

  // Sample mode
  useEffect(() => {
    if (sampleMode) {
      setStocks(SAMPLE_STOCKS)
      setMarketSummary(SAMPLE_SUMMARY)
      setLastUpdated(new Date().toISOString())
      const newSparklines: Record<string, { v: number }[]> = {}
      SAMPLE_STOCKS.forEach(s => {
        newSparklines[s.symbol] = generateSparkline(s.current_price, s.price_change)
      })
      setSparklines(newSparklines)
    }
  }, [sampleMode])

  // Derived
  const displayStocks = stocks.filter(s => watchlist.includes(s?.symbol))
  const totalValue = displayStocks.reduce((acc, s) => acc + (s?.current_price ?? 0), 0)
  const totalChange = displayStocks.reduce((acc, s) => acc + (s?.price_change ?? 0), 0)
  const totalPrevValue = totalValue - totalChange
  const totalPct = totalPrevValue !== 0 ? (totalChange / totalPrevValue) * 100 : 0
  const topGainer = displayStocks.length > 0 ? displayStocks.reduce((best, s) => ((s?.percent_change ?? -Infinity) > (best?.percent_change ?? -Infinity) ? s : best), displayStocks[0]) : null
  const topLoser = displayStocks.length > 0 ? displayStocks.reduce((worst, s) => ((s?.percent_change ?? Infinity) < (worst?.percent_change ?? Infinity) ? s : worst), displayStocks[0]) : null

  const countdownMins = Math.floor(countdown / 60)
  const countdownSecs = countdown % 60

  return (
    <div className="min-h-screen bg-background text-foreground font-sans flex flex-col">
      {/* HEADER */}
      <header className="sticky top-0 z-50 bg-card/95 backdrop-blur-sm border-b border-border px-3 py-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button className="md:hidden p-1 rounded-sm hover:bg-muted transition-colors" onClick={() => setSidebarOpen(!sidebarOpen)} aria-label="Toggle sidebar">
            <FiMenu size={18} />
          </button>
          <RiPulseLine size={20} className="text-primary" />
          <span className="font-semibold text-base tracking-tight">StockPulse</span>
        </div>

        <div className="hidden sm:flex items-center gap-1.5 text-xs">
          <span className={`w-2 h-2 rounded-full shrink-0 ${marketOpen ? 'bg-accent animate-pulse' : 'bg-destructive'}`} />
          <span className="text-muted-foreground">{marketOpen ? 'Market Open' : 'Market Closed'}</span>
        </div>

        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
            <span className="hidden sm:inline">Sample Data</span>
            <button
              role="switch"
              aria-checked={sampleMode}
              onClick={() => setSampleMode(!sampleMode)}
              className={`relative w-8 h-4 rounded-full transition-colors ${sampleMode ? 'bg-primary' : 'bg-muted'}`}
            >
              <span className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-transform ${sampleMode ? 'translate-x-4' : 'translate-x-0.5'}`} />
            </button>
          </label>

          <span className="hidden md:inline text-[10px] text-muted-foreground font-mono">{lastUpdated ? formatTimestamp(lastUpdated) : '--:--'}</span>

          <button
            disabled={loading}
            onClick={() => fetchStockData(watchlist)}
            className="flex items-center gap-1 px-2 py-1 rounded-sm bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90 transition-colors disabled:opacity-50"
          >
            <FiRefreshCw size={12} className={loading ? 'animate-spin' : ''} />
            <span className="hidden sm:inline">{loading ? 'Refreshing' : 'Refresh'}</span>
          </button>

          <span className={`w-2 h-2 rounded-full shrink-0 ${loading ? 'bg-yellow-500 animate-pulse' : 'bg-accent'}`} title={loading ? 'Fetching' : 'Connected'} />
        </div>
      </header>

      {/* ERROR BANNER */}
      {error && (
        <div className="bg-destructive/10 border-b border-destructive/30 px-3 py-2 flex items-center gap-2 text-xs text-destructive">
          <FiAlertCircle size={14} className="shrink-0" />
          <span className="flex-1 truncate">{error}</span>
          <button onClick={() => fetchStockData(watchlist)} className="underline hover:no-underline text-xs shrink-0">Retry</button>
          <button onClick={() => setError(null)} className="shrink-0"><FiX size={14} /></button>
        </div>
      )}

      {/* BODY */}
      <div className="flex flex-1 overflow-hidden">
        {/* MAIN CONTENT */}
        <main className="flex-1 overflow-y-auto p-3 space-y-3">
          {/* Market Summary */}
          <div className="bg-card border border-border rounded-sm p-3 border-l-2 border-l-primary">
            <div className="flex items-center gap-1.5 mb-1">
              <RiStockLine size={14} className="text-primary" />
              <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Market Summary</span>
            </div>
            {marketSummary ? (
              <div className="text-sm text-foreground/90">{renderMarkdown(marketSummary)}</div>
            ) : (
              <p className="text-sm text-muted-foreground italic">Awaiting market data...</p>
            )}
          </div>

          {/* Stock Grid */}
          {loading && displayStocks.length === 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {watchlist.map(sym => <SkeletonCard key={sym} />)}
            </div>
          ) : displayStocks.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {displayStocks.map(stock => (
                <StockCard
                  key={stock?.symbol ?? Math.random()}
                  stock={stock}
                  sparklineData={sparklines[stock?.symbol] ?? []}
                />
              ))}
            </div>
          ) : (
            <div className="bg-card border border-border rounded-sm p-8 text-center">
              <FiActivity size={32} className="mx-auto text-muted-foreground mb-2" />
              <p className="text-sm text-muted-foreground">Add stocks to your watchlist to begin tracking</p>
              <p className="text-xs text-muted-foreground/60 mt-1">Use the sidebar to add ticker symbols</p>
            </div>
          )}

          {/* Loading indicator when refreshing existing data */}
          {loading && displayStocks.length > 0 && (
            <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground py-1">
              <FiRefreshCw size={12} className="animate-spin" />
              <span>Refreshing stock data...</span>
            </div>
          )}

          {/* Agent Info */}
          <div className="bg-card border border-border rounded-sm p-2">
            <div className="flex items-center gap-2 text-[10px] text-muted-foreground flex-wrap">
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${activeAgentId ? 'bg-accent animate-pulse' : 'bg-muted-foreground/40'}`} />
              <span className="font-medium">Stock Ticker Agent</span>
              <span className="text-muted-foreground/40">|</span>
              <span className="font-mono">{AGENT_ID.slice(0, 12)}...</span>
              <span className="text-muted-foreground/40">|</span>
              <span>Perplexity sonar-reasoning-pro</span>
              {activeAgentId && <span className="ml-auto text-accent font-medium">Active</span>}
            </div>
          </div>
        </main>

        {/* SIDEBAR */}
        {/* Mobile overlay */}
        {sidebarOpen && (
          <div className="fixed inset-0 z-40 bg-background/60 md:hidden" onClick={() => setSidebarOpen(false)} />
        )}

        <aside className={`fixed right-0 top-0 bottom-0 z-50 w-72 bg-card border-l border-border overflow-y-auto transition-transform duration-200 md:relative md:z-auto md:translate-x-0 md:transition-none ${sidebarOpen ? 'translate-x-0' : 'translate-x-full'}`}>
          {/* Mobile close */}
          <div className="md:hidden flex items-center justify-between p-2 border-b border-border sticky top-0 bg-card z-10">
            <span className="text-xs font-medium">Dashboard Panel</span>
            <button onClick={() => setSidebarOpen(false)} aria-label="Close sidebar"><FiX size={16} /></button>
          </div>

          {/* Watchlist */}
          <div className="p-3 border-b border-border">
            <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-2">Watchlist</h3>
            <div className="flex gap-1 mb-2">
              <input
                type="text"
                placeholder="Symbol"
                value={newSymbol}
                onChange={e => setNewSymbol(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
                onKeyDown={e => { if (e.key === 'Enter') handleAddStock() }}
                maxLength={5}
                className="flex-1 min-w-0 bg-input border border-border rounded-sm px-2 py-1 text-xs font-mono text-foreground placeholder:text-muted-foreground outline-none focus:border-primary transition-colors"
              />
              <button
                onClick={handleAddStock}
                disabled={!newSymbol.trim()}
                className="px-2 py-1 bg-primary text-primary-foreground rounded-sm text-xs font-medium hover:bg-primary/90 transition-colors disabled:opacity-40 flex items-center gap-0.5 shrink-0"
              >
                <FiPlus size={12} />
                Add
              </button>
            </div>
            <div className="space-y-0.5 max-h-44 overflow-y-auto">
              {watchlist.map(sym => (
                <div key={sym} className="flex items-center justify-between px-2 py-1 rounded-sm hover:bg-muted/50 group transition-colors">
                  <span className="text-xs font-mono font-medium">{sym}</span>
                  <button onClick={() => handleRemoveStock(sym)} className="opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive" aria-label={`Remove ${sym}`}>
                    <FiX size={12} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Refresh Settings */}
          <div className="p-3 border-b border-border">
            <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-2">Refresh Settings</h3>
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <label className="text-xs text-muted-foreground shrink-0">Interval:</label>
                <select
                  value={refreshInterval}
                  onChange={e => {
                    const v = Number(e.target.value)
                    setRefreshInterval(v)
                    setCountdown(v * 60)
                  }}
                  className="flex-1 min-w-0 bg-input border border-border rounded-sm px-2 py-1 text-xs text-foreground outline-none focus:border-primary cursor-pointer"
                >
                  <option value={1}>1 min</option>
                  <option value={5}>5 min</option>
                  <option value={15}>15 min</option>
                  <option value={30}>30 min</option>
                </select>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <FiClock size={12} className="shrink-0" />
                <span>Next refresh in</span>
                <span className="font-mono text-foreground">{String(countdownMins).padStart(2, '0')}:{String(countdownSecs).padStart(2, '0')}</span>
              </div>
            </div>
          </div>

          {/* Schedule Management */}
          <div className="p-3 border-b border-border">
            <button
              onClick={() => setScheduleExpanded(!scheduleExpanded)}
              className="flex items-center justify-between w-full text-xs font-medium text-muted-foreground uppercase tracking-wide mb-2 hover:text-foreground transition-colors"
            >
              <span>Schedule</span>
              {scheduleExpanded ? <FiChevronUp size={12} /> : <FiChevronDown size={12} />}
            </button>

            {scheduleExpanded && (
              <div className="space-y-2">
                {scheduleInfo ? (
                  <>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${scheduleInfo.is_active ? 'bg-accent' : 'bg-destructive'}`} />
                        <span className="text-xs">{scheduleInfo.is_active ? 'Active' : 'Paused'}</span>
                      </div>
                      <span className="text-[10px] text-muted-foreground font-mono">{scheduleInfo.cron_expression ? cronToHuman(scheduleInfo.cron_expression) : '--'}</span>
                    </div>

                    {scheduleInfo.next_run_time && (
                      <div className="text-[10px] text-muted-foreground">
                        <span className="font-medium">Next run: </span>{formatTimestamp(scheduleInfo.next_run_time)}
                      </div>
                    )}

                    {scheduleInfo.last_run_at && (
                      <div className="text-[10px] text-muted-foreground">
                        <span className="font-medium">Last run: </span>{formatTimestamp(scheduleInfo.last_run_at)}
                        {scheduleInfo.last_run_success != null && (
                          <span className={`ml-1 ${scheduleInfo.last_run_success ? 'text-accent' : 'text-destructive'}`}>
                            {scheduleInfo.last_run_success ? '(success)' : '(failed)'}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="flex gap-1">
                      <button
                        onClick={handleToggleSchedule}
                        disabled={scheduleLoading}
                        className={`flex-1 flex items-center justify-center gap-1 px-2 py-1.5 rounded-sm text-xs font-medium transition-colors disabled:opacity-50 ${scheduleInfo.is_active ? 'bg-destructive/15 text-destructive hover:bg-destructive/25' : 'bg-accent/15 text-accent hover:bg-accent/25'}`}
                      >
                        {scheduleInfo.is_active ? <><FiPause size={10} /> Pause</> : <><FiPlay size={10} /> Resume</>}
                      </button>
                      <button
                        onClick={handleTriggerNow}
                        disabled={scheduleLoading}
                        className="flex-1 flex items-center justify-center gap-1 px-2 py-1.5 rounded-sm bg-primary/15 text-primary hover:bg-primary/25 text-xs font-medium transition-colors disabled:opacity-50"
                      >
                        <FiZap size={10} /> Run Now
                      </button>
                    </div>

                    {/* Execution Logs */}
                    {Array.isArray(executionLogs) && executionLogs.length > 0 && (
                      <div className="space-y-1 mt-1">
                        <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-wide">Recent Runs</span>
                        {executionLogs.map((log, idx) => (
                          <div key={log?.id ?? idx} className="flex items-center gap-1.5 text-[10px] px-1.5 py-0.5 rounded-sm bg-muted/30">
                            {log?.success ? <FiCheckCircle size={10} className="text-accent shrink-0" /> : <FiXCircle size={10} className="text-destructive shrink-0" />}
                            <span className="text-muted-foreground font-mono truncate flex-1">{formatTimestamp(log?.executed_at)}</span>
                            <span className="text-muted-foreground shrink-0">#{log?.attempt ?? '-'}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : scheduleLoading ? (
                  <div className="animate-pulse space-y-2">
                    <div className="h-3 w-24 bg-muted rounded-sm" />
                    <div className="h-3 w-32 bg-muted rounded-sm" />
                    <div className="h-6 w-full bg-muted rounded-sm" />
                  </div>
                ) : (
                  <p className="text-[10px] text-muted-foreground">Schedule data unavailable</p>
                )}
              </div>
            )}
          </div>

          {/* Portfolio Summary */}
          <div className="p-3">
            <h3 className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-2">Portfolio Summary</h3>
            {displayStocks.length > 0 ? (
              <div className="space-y-2">
                <div>
                  <div className="text-[10px] text-muted-foreground">Total Value (1 share ea.)</div>
                  <div className="font-mono text-lg font-semibold">{formatPrice(totalValue)}</div>
                  <div className={`flex items-center gap-1 text-xs font-mono ${totalChange >= 0 ? 'text-accent' : 'text-destructive'}`}>
                    {totalChange >= 0 ? <FiTrendingUp size={11} /> : <FiTrendingDown size={11} />}
                    <span>{formatChange(totalChange)}</span>
                    <span className={`px-1 py-px rounded-sm text-[10px] ${totalChange >= 0 ? 'bg-accent/15' : 'bg-destructive/15'}`}>
                      {formatPct(totalPct)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {topGainer && (
                    <div className="bg-accent/5 border border-accent/20 rounded-sm p-1.5">
                      <div className="text-[10px] text-muted-foreground mb-0.5">Top Gainer</div>
                      <div className="font-mono text-xs font-medium">{topGainer?.symbol ?? '--'}</div>
                      <div className="text-[10px] font-mono text-accent">{formatPct(topGainer?.percent_change)}</div>
                    </div>
                  )}
                  {topLoser && (
                    <div className="bg-destructive/5 border border-destructive/20 rounded-sm p-1.5">
                      <div className="text-[10px] text-muted-foreground mb-0.5">Top Loser</div>
                      <div className="font-mono text-xs font-medium">{topLoser?.symbol ?? '--'}</div>
                      <div className="text-[10px] font-mono text-destructive">{formatPct(topLoser?.percent_change)}</div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-[10px] text-muted-foreground italic">No stock data yet</p>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}
