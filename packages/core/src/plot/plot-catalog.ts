import type { PlotSpec } from "./plot-spec.js";

export { PLOT_TOOL_GUIDE } from "./plot-guide.prompt.js";

export type ChartCatalogEntry = {
  name: string;
  when: string;
  keywords: string;
  /** Complete runnable example: substitute your own rows and column names. */
  spec: PlotSpec;
};

const SALES = [
  { quarter: "Q1", region: "east", sales: 120 },
  { quarter: "Q2", region: "east", sales: 185 },
  { quarter: "Q3", region: "east", sales: 143 },
  { quarter: "Q4", region: "east", sales: 210 },
  { quarter: "Q1", region: "west", sales: 90 },
  { quarter: "Q2", region: "west", sales: 132 },
  { quarter: "Q3", region: "west", sales: 166 },
  { quarter: "Q4", region: "west", sales: 158 },
];

const MEASURES = [
  { size: 4.2, weight: 31, kind: "a" },
  { size: 5.1, weight: 42, kind: "a" },
  { size: 6.3, weight: 51, kind: "b" },
  { size: 4.8, weight: 36, kind: "b" },
  { size: 5.9, weight: 48, kind: "a" },
  { size: 6.8, weight: 57, kind: "b" },
  { size: 5.4, weight: 44, kind: "a" },
  { size: 4.5, weight: 33, kind: "b" },
];

export const CHART_CATALOG: ChartCatalogEntry[] = [
  {
    name: "bar",
    when: "Compare one value across categories",
    keywords: "bar column comparison rank vendor category",
    spec: {
      title: "Sales by quarter",
      data: SALES.slice(0, 4),
      marks: [{ type: "barY", options: { x: "quarter", y: "sales" } }],
    },
  },
  {
    name: "horizontal bar",
    when: "Compare categories with long names, sorted by value",
    keywords: "bar horizontal rank sorted top",
    spec: {
      title: "Sales by quarter",
      data: SALES.slice(0, 4),
      marginLeft: 60,
      marks: [{ type: "barX", options: { y: "quarter", x: "sales", sort: { y: "-x" } } }],
    },
  },
  {
    name: "stacked bar",
    when: "Category totals split by a sub-category",
    keywords: "stacked composition part-of-whole share breakdown",
    spec: {
      title: "Sales by quarter and region",
      data: SALES,
      marks: [{ type: "barY", options: { x: "quarter", y: "sales", fill: "region" } }],
    },
  },
  {
    name: "grouped bar",
    when: "Compare sub-categories side by side within groups",
    keywords: "grouped side-by-side clustered",
    spec: {
      title: "Sales by region per quarter",
      data: SALES,
      marks: [
        { type: "barY", options: { fx: "quarter", x: "region", y: "sales", fill: "region" } },
      ],
    },
  },
  {
    name: "normalized bar",
    when: "Compare percentage shares across categories",
    keywords: "percent share normalized 100%",
    spec: {
      title: "Regional share per quarter",
      data: SALES,
      y: { percent: true },
      marks: [
        {
          type: "barY",
          transform: { name: "normalizeY", outputs: { basis: "sum" } },
          options: { x: "quarter", y: "sales", fill: "region" },
        },
      ],
    },
  },
  {
    name: "histogram",
    when: "Distribution of one numeric column",
    keywords: "histogram distribution frequency bins spread",
    spec: {
      title: "Weight distribution",
      data: MEASURES,
      marks: [
        {
          type: "rectY",
          transform: { name: "binX", outputs: { y: "count" } },
          options: { x: "weight" },
        },
        { type: "ruleY", data: [0] },
      ],
    },
  },
  {
    name: "scatter",
    when: "Relationship between two numeric columns",
    keywords: "scatter correlation relationship points xy",
    spec: {
      title: "Weight vs size",
      data: MEASURES,
      grid: true,
      marks: [{ type: "dot", options: { x: "size", y: "weight", stroke: "kind" } }],
    },
  },
  {
    name: "scatter with trend",
    when: "Relationship plus a linear trend line",
    keywords: "regression trend fit correlation",
    spec: {
      title: "Weight vs size with trend",
      data: MEASURES,
      marks: [
        { type: "dot", options: { x: "size", y: "weight" } },
        { type: "linearRegressionY", options: { x: "size", y: "weight", stroke: "red" } },
      ],
    },
  },
  {
    name: "bubble",
    when: "Scatter with a third value shown as dot size",
    keywords: "bubble size magnitude three variables",
    spec: {
      title: "Sized by weight",
      data: MEASURES,
      marks: [
        {
          type: "dot",
          options: { x: "size", y: "weight", r: "weight", fill: "kind", fillOpacity: 0.6 },
        },
      ],
    },
  },
  {
    name: "line",
    when: "A value changing over an ordered axis (time)",
    keywords: "line time series trend over-time",
    spec: {
      title: "Sales over quarters",
      data: SALES.slice(0, 4),
      marks: [
        { type: "lineY", options: { x: "quarter", y: "sales" } },
        { type: "dot", options: { x: "quarter", y: "sales" } },
      ],
    },
  },
  {
    name: "multi line",
    when: "One line per category over time",
    keywords: "multi-series lines compare trends",
    spec: {
      title: "Sales by region",
      data: SALES,
      marks: [{ type: "lineY", options: { x: "quarter", y: "sales", stroke: "region" } }],
    },
  },
  {
    name: "area",
    when: "Magnitude over time with filled area",
    keywords: "area filled volume cumulative",
    spec: {
      title: "Sales area",
      data: SALES.slice(0, 4),
      marks: [
        { type: "areaY", options: { x: "quarter", y: "sales", fillOpacity: 0.4 } },
        { type: "lineY", options: { x: "quarter", y: "sales" } },
      ],
    },
  },
  {
    name: "stacked area",
    when: "Composition over time",
    keywords: "stacked area composition over-time streamgraph",
    spec: {
      title: "Sales composition",
      data: SALES,
      marks: [{ type: "areaY", options: { x: "quarter", y: "sales", fill: "region" } }],
    },
  },
  {
    name: "heatmap",
    when: "A value across two categorical axes",
    keywords: "heatmap matrix grid cells intensity",
    spec: {
      title: "Sales heat",
      data: SALES,
      marks: [{ type: "cell", options: { x: "quarter", y: "region", fill: "sales" } }],
    },
  },
  {
    name: "box plot",
    when: "Distribution summary per category",
    keywords: "box whisker quartile median outliers",
    spec: {
      title: "Weight by kind",
      data: MEASURES,
      marks: [{ type: "boxY", options: { x: "kind", y: "weight" } }],
    },
  },
  {
    name: "strip plot",
    when: "Raw value ticks per category",
    keywords: "strip ticks raw values jitter",
    spec: {
      title: "Weights by kind",
      data: MEASURES,
      marks: [{ type: "tickX", options: { x: "weight", y: "kind" } }],
    },
  },
  {
    name: "waffle",
    when: "Part-of-whole as counted squares (pie-chart alternative)",
    keywords: "waffle pie donut share proportion",
    spec: {
      title: "Sales share",
      data: SALES.slice(0, 4),
      marks: [{ type: "waffleY", options: { x: "quarter", y: "sales", fill: "quarter" } }],
    },
  },
  {
    name: "small multiples",
    when: "Same chart repeated per category",
    keywords: "facets small-multiples panels grid per-category",
    spec: {
      title: "Per-region panels",
      data: SALES,
      marks: [{ type: "barY", options: { x: "quarter", y: "sales", fx: "region" } }],
    },
  },
  {
    name: "moving average",
    when: "Smooth a noisy series",
    keywords: "rolling moving average smooth window",
    spec: {
      title: "Smoothed sales",
      data: SALES,
      marks: [
        { type: "lineY", options: { x: "quarter", y: "sales", stroke: "#bbb" } },
        {
          type: "lineY",
          transform: { name: "windowY", outputs: { k: 3, reduce: "mean" } },
          options: { x: "quarter", y: "sales" },
        },
      ],
    },
  },
  {
    name: "annotated",
    when: "Any chart plus reference lines and labels",
    keywords: "annotation reference threshold target label",
    spec: {
      title: "Sales vs target",
      data: SALES.slice(0, 4),
      marks: [
        { type: "barY", options: { x: "quarter", y: "sales" } },
        { type: "ruleY", data: [150], options: { stroke: "red" } },
        {
          type: "text",
          data: [{ quarter: "Q1", sales: 160 }],
          options: { x: "quarter", y: "sales", text: ["target 150"], fill: "red" },
        },
      ],
    },
  },
  {
    name: "streamgraph",
    when: "Composition over time around a flowing center line",
    keywords: "streamgraph stream wiggle flowing composition over-time",
    spec: {
      title: "Sales stream",
      data: SALES,
      marks: [
        { type: "areaY", options: { x: "quarter", y: "sales", fill: "region", offset: "wiggle" } },
      ],
    },
  },
  {
    name: "hexbin",
    when: "Crowded scatterplot as hexagons colored by point count",
    keywords: "hexbin hexagon density overplotting crowded bins",
    spec: {
      title: "Weight vs size density",
      data: MEASURES,
      marks: [
        {
          type: "dot",
          transform: { name: "hexbin", outputs: { fill: "count" } },
          options: { x: "size", y: "weight" },
        },
      ],
    },
  },
  {
    name: "density",
    when: "Smoothed outlines of where 2D points concentrate",
    keywords: "density kde smooth concentration 2d clusters",
    spec: {
      title: "Weight vs size density",
      data: MEASURES,
      marks: [
        {
          type: "density",
          options: { x: "size", y: "weight", stroke: "steelblue", bandwidth: 40, thresholds: 5 },
        },
        { type: "dot", options: { x: "size", y: "weight" } },
      ],
    },
  },
  {
    name: "contour",
    when: "Level lines of a grid of numbers, row by row (width and height are the grid size)",
    keywords: "contour isolines levels surface elevation grid topography",
    spec: {
      title: "Peak",
      data: [1, 2, 3, 2, 1, 2, 4, 6, 4, 2, 2, 4, 5, 4, 2, 1, 2, 3, 2, 1],
      marks: [{ type: "contour", options: { width: 5, height: 4 } }],
    },
  },
  {
    name: "tree",
    when: "A hierarchy drawn from slash-separated paths (the data is the list of paths)",
    keywords: "tree hierarchy folders parent child org-chart taxonomy",
    spec: {
      title: "Folders",
      data: ["home/docs/guide", "home/docs/notes", "home/pics/cat"],
      marginLeft: 50,
      marginRight: 60,
      inset: 10,
      x: { axis: null },
      y: { axis: null },
      marks: [{ type: "tree", options: { fill: "currentColor" } }],
    },
  },
  {
    name: "flow arrows",
    when: "Directed links between points: one row per link from (x1,y1) to (x2,y2)",
    keywords: "network flow arrow link edges graph route movement migration",
    spec: {
      title: "Moves between sites",
      data: [
        { x1: 1, y1: 1, x2: 4, y2: 3 },
        { x1: 4, y1: 3, x2: 2, y2: 5 },
        { x1: 2, y1: 5, x2: 1, y2: 1 },
      ],
      marks: [{ type: "arrow", options: { x1: "x1", y1: "y1", x2: "x2", y2: "y2", bend: true } }],
    },
  },
  {
    name: "candlestick",
    when: "A low-high range per period with a thicker open-close body",
    keywords: "candlestick range ohlc stock high-low interval min-max",
    spec: {
      title: "Weekly price range",
      data: [
        { week: "W1", low: 98, high: 110, open: 101, close: 107, trend: "up" },
        { week: "W2", low: 99, high: 112, open: 107, close: 102, trend: "down" },
        { week: "W3", low: 95, high: 106, open: 102, close: 104, trend: "up" },
        { week: "W4", low: 100, high: 115, open: 104, close: 113, trend: "up" },
      ],
      marks: [
        { type: "ruleX", options: { x: "week", y1: "low", y2: "high" } },
        {
          type: "ruleX",
          options: { x: "week", y1: "open", y2: "close", stroke: "trend", strokeWidth: 6 },
        },
      ],
    },
  },
  {
    name: "map",
    when: "Points on a world map: x is longitude and y is latitude in degrees",
    keywords: "map geo world projection longitude latitude locations cities",
    spec: {
      title: "Cities",
      projection: "equal-earth",
      data: [
        { lon: -77, lat: -12 },
        { lon: 31, lat: 30 },
        { lon: 140, lat: 36 },
        { lon: 116, lat: -32 },
      ],
      marks: [
        { type: "sphere" },
        { type: "graticule" },
        { type: "dot", options: { x: "lon", y: "lat", fill: "red", r: 4 } },
      ],
    },
  },
];

export function searchChartCatalog(query?: string): ChartCatalogEntry[] {
  if (!query || typeof query !== "string") return CHART_CATALOG;
  const needles = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = CHART_CATALOG.filter((entry) => {
    const haystack = `${entry.name} ${entry.when} ${entry.keywords}`.toLowerCase();
    return needles.some((needle) => haystack.includes(needle));
  });
  return matches.length > 0 ? matches : CHART_CATALOG;
}
