/**
 * Availability heatmaps, drawn with d3 v7.
 *
 *   drawMonthlyHeatmap  the small grid in the site popup: one row per year,
 *                       one column per month (live site: createMonthlyHeatmap)
 *   drawDailyHeatmap    the calendar opened from it: one strip per year, one
 *                       cell per day (live site: generateHeatmapOverview)
 *
 * Changes from the live site:
 *   - d3 4.9.1 -> 7.9.0. The click handler signature changed in v6
 *     (`(event, datum)` instead of a global `d3.event`).
 *   - Year and month labels, and a hover tooltip with the exact value. The live
 *     grids are unlabelled.
 *   - A year missing from the daily payload shows as "No data". The live site
 *     defaulted it to 0 and painted it red.
 *   - Weeks start on Monday (UK convention); the live calendar starts on Sunday.
 *   - Newest year at the top of the daily calendar.
 */

import { AVAILABILITY_BANDS, NO_DATA } from "./20261202_225731_config.js";
import { hideTooltip, showTooltip } from "./20261203_122258_tooltip.js";

const MONTHS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const MONTH_NAMES = d3.timeFormat("%b");
const DAY_FORMAT = d3.timeFormat("%a %e %b %Y");

/** Band for one value. null/undefined means no data; values are whole percentages. */
export function bandFor(value) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) return NO_DATA;
    const v = Number(value);
    return AVAILABILITY_BANDS.find((b) => v >= b.min && v <= b.max) ?? AVAILABILITY_BANDS[AVAILABILITY_BANDS.length - 1];
}

/** "96%" or "No data". */
function formatValue(value) {
    return value === null || value === undefined ? "No data" : `${value}%`;
}

// ---------------------------------------------------------------------------
// Legend
// ---------------------------------------------------------------------------

/** Legend for both heatmaps: the four bands, best first, then "No data". */
export function legendHtml() {
    const items = [...AVAILABILITY_BANDS, NO_DATA]
        .map((b) => `<span class="heat-legend__item"><i style="background:${b.colour}"></i>${b.label}</span>`)
        .join("");
    return `<div class="heat-legend">${items}</div>`;
}

// ---------------------------------------------------------------------------
// Monthly grid (popup)
// ---------------------------------------------------------------------------

/**
 * Draw the monthly grid.
 *
 * @param {HTMLElement} container emptied and filled
 * @param {(number|null)[][]} rows one row of 12 values per year, oldest first;
 *        the last row is the current year (the endpoint carries no years)
 * @param {Object} [options]
 * @param {() => void} [options.onClick] called when the grid is clicked
 */
export function drawMonthlyHeatmap(container, rows, { onClick } = {}) {
    const cell = { w: 18, h: 9, gap: 2 };
    const margin = { top: 12, left: 32 };
    const lastYear = new Date().getFullYear();
    const firstYear = lastYear - rows.length + 1;
    const width = margin.left + 12 * (cell.w + cell.gap);
    const height = margin.top + rows.length * (cell.h + cell.gap);

    container.replaceChildren();
    const svg = d3
        .select(container)
        .append("svg")
        .attr("class", "monthly-heatmap")
        .attr("width", width)
        .attr("height", height)
        .attr("role", "img")
        .attr("aria-label", `Monthly availability ${firstYear} to ${lastYear}`);

    // Month initials across the top.
    svg.append("g")
        .attr("class", "axis-label")
        .selectAll("text")
        .data(MONTHS)
        .join("text")
        .attr("x", (_, i) => margin.left + i * (cell.w + cell.gap) + cell.w / 2)
        .attr("y", 8)
        .attr("text-anchor", "middle")
        .text((d) => d);

    // One group per year, labelled on the left.
    const row = svg
        .selectAll("g.year")
        .data(rows)
        .join("g")
        .attr("class", "year")
        .attr("transform", (_, i) => `translate(0,${margin.top + i * (cell.h + cell.gap)})`);

    row.append("text")
        .attr("class", "axis-label")
        .attr("x", margin.left - 5)
        .attr("y", cell.h / 2)
        .attr("text-anchor", "end")
        .attr("dominant-baseline", "central")
        .text((_, i) => firstYear + i);

    row.selectAll("rect")
        .data((values, yearIndex) => values.map((value, month) => ({ value, month, year: firstYear + yearIndex })))
        .join("rect")
        .attr("x", (d) => margin.left + d.month * (cell.w + cell.gap))
        .attr("width", cell.w)
        .attr("height", cell.h)
        .attr("rx", 1.5)
        .attr("fill", (d) => bandFor(d.value).colour)
        .on("mousemove", (event, d) =>
            showTooltip(event, `<strong>${MONTH_NAMES(new Date(d.year, d.month, 1))} ${d.year}</strong><br>${formatValue(d.value)}`),
        )
        .on("mouseleave", hideTooltip);

    if (onClick) {
        svg.classed("is-clickable", true).on("click", () => {
            hideTooltip();
            onClick();
        });
    }
}

// ---------------------------------------------------------------------------
// Daily calendar (dialog)
// ---------------------------------------------------------------------------

/** Monday-based weekday, 0 = Monday ... 6 = Sunday. */
const weekday = (date) => (date.getDay() + 6) % 7;
/** Week column of a date within its year, weeks starting Monday. */
const weekOfYear = (date) => d3.timeMonday.count(d3.timeYear(date), date);

/**
 * Outline of one month on the calendar grid (ported from the live site's
 * pathMonth, adapted to Monday-first weeks).
 */
function monthOutline(monthStart, size) {
    const monthEnd = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0);
    const d0 = weekday(monthStart), w0 = weekOfYear(monthStart);
    const d1 = weekday(monthEnd), w1 = weekOfYear(monthEnd);
    return `M${(w0 + 1) * size},${d0 * size}H${w0 * size}V${7 * size}H${w1 * size}V${(d1 + 1) * size}H${(w1 + 1) * size}V0H${(w0 + 1) * size}Z`;
}

/**
 * Draw the daily calendar.
 *
 * @param {HTMLElement} container emptied and filled
 * @param {{year:string, values:(number|null)[]}[]} years one entry per year,
 *        `values[i]` being day i of that year (0 = 1 January)
 */
export function drawDailyHeatmap(container, years) {
    const size = 11; // cell pitch; each cell is drawn 1 px smaller to leave a gap
    const margin = { top: 14, left: 40, right: 64 };
    const width = margin.left + 53 * size + margin.right;
    const height = margin.top + 7 * size + 6;

    const byYear = new Map(years.map((y) => [Number(y.year), y.values]));
    const lastYear = new Date().getFullYear();
    const firstYear = Math.min(lastYear, ...byYear.keys());
    const yearList = d3.range(lastYear, firstYear - 1, -1); // newest first

    container.replaceChildren();
    const svg = d3
        .select(container)
        .selectAll("svg")
        .data(yearList)
        .join("svg")
        .attr("class", "daily-heatmap")
        .attr("width", width)
        .attr("height", height)
        .attr("role", "img")
        .attr("aria-label", (y) => `Daily availability ${y}`);

    const g = svg.append("g").attr("transform", `translate(${margin.left},${margin.top})`);

    // Year label on the left, Monday/Wednesday/Friday markers beside it.
    g.append("text").attr("class", "year-label").attr("x", -34).attr("y", 3.5 * size).attr("dominant-baseline", "central").text((y) => y);
    g.selectAll("text.weekday")
        .data([["M", 0], ["W", 2], ["F", 4]])
        .join("text")
        .attr("class", "axis-label weekday")
        .attr("x", -4)
        .attr("y", ([, d]) => d * size + size / 2)
        .attr("text-anchor", "end")
        .attr("dominant-baseline", "central")
        .text(([l]) => l);

    // Month names above the strip.
    g.selectAll("text.month")
        .data((y) => d3.timeMonths(new Date(y, 0, 1), new Date(y + 1, 0, 1)))
        .join("text")
        .attr("class", "axis-label month")
        .attr("x", (d) => weekOfYear(d) * size + 2)
        .attr("y", -4)
        .text(MONTH_NAMES);

    // Day cells.
    g.selectAll("rect")
        .data((y) => {
            const values = byYear.get(y);
            return d3.timeDays(new Date(y, 0, 1), new Date(y + 1, 0, 1)).map((date, i) => ({
                date,
                value: values ? values[i] ?? null : null,
            }));
        })
        .join("rect")
        .attr("width", size - 1)
        .attr("height", size - 1)
        .attr("rx", 1.5)
        .attr("x", (d) => weekOfYear(d.date) * size)
        .attr("y", (d) => weekday(d.date) * size)
        .attr("fill", (d) => bandFor(d.value).colour)
        .on("mousemove", (event, d) => showTooltip(event, `<strong>${DAY_FORMAT(d.date)}</strong><br>${formatValue(d.value)}`))
        .on("mouseleave", hideTooltip);

    // Month outlines, on top of the cells.
    g.append("g")
        .attr("class", "month-outline")
        .selectAll("path")
        .data((y) => d3.timeMonths(new Date(y, 0, 1), new Date(y + 1, 0, 1)))
        .join("path")
        .attr("d", (d) => monthOutline(d, size));

    // Average over the days that have a value, to the right of the strip.
    g.append("text")
        .attr("class", "year-summary")
        .attr("x", 53 * size + 8)
        .attr("y", 3.5 * size)
        .attr("dominant-baseline", "central")
        .text((y) => {
            const values = (byYear.get(y) ?? []).filter((v) => v !== null && v !== undefined);
            return values.length ? `avg ${Math.round(d3.mean(values))}%` : "no data";
        });
}
