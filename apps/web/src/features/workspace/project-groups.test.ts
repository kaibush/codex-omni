/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from "vitest";
import type { Project, ProjectGroup } from "@/types";
import {
  UNGROUPED_SECTION_ID,
  buildGroupedProjectSections,
  encodeCustomGroupIcon,
  parseCustomGroupIcon,
  readSidebarProjectViewMode,
  reorderGroupIds,
  writeSidebarProjectViewMode
} from "./project-groups";

const makeProject = (id: string, name: string, groupId: string | null = null): Project => ({
  id,
  name,
  displayPath: `/repo/${name}`,
  realPath: `/repo/${name}`,
  providerId: null,
  groupId,
  createdAt: 100,
  updatedAt: 100
});

const makeGroup = (id: string, name: string, sortOrder: number, collapsed = false): ProjectGroup => ({
  id,
  name,
  color: "#6366f1",
  icon: null,
  sortOrder,
  collapsed,
  createdAt: 100 + sortOrder,
  updatedAt: 100 + sortOrder
});

afterEach(() => {
  localStorage.clear();
});

describe("project groups helpers", () => {
  it("persists and reads sidebar view mode isolated by subpath scope", () => {
    expect(readSidebarProjectViewMode("/us/")).toBe("flat");
    writeSidebarProjectViewMode("grouped", "/us/");
    expect(readSidebarProjectViewMode("/us/")).toBe("grouped");
    expect(readSidebarProjectViewMode("/ca/")).toBe("flat");
    writeSidebarProjectViewMode("flat", "/us/");
    expect(readSidebarProjectViewMode("/us/")).toBe("flat");
  });

  it("encodes and parses custom emoji or short text group icons", () => {
    expect(encodeCustomGroupIcon("🚀")).toBe("custom:🚀");
    expect(parseCustomGroupIcon("custom:🚀")).toBe("🚀");
    expect(encodeCustomGroupIcon("  AI网关  ")).toBe("custom:AI");
    expect(encodeCustomGroupIcon("   ")).toBeNull();
    expect(parseCustomGroupIcon("rocket")).toBeNull();
  });

  it("groups projects by sortOrder and places ungrouped projects at the bottom", () => {
    const groups = [makeGroup("g2", "客户项目", 1), makeGroup("g1", "核心产品", 0)];
    const projects = [
      makeProject("p1", "alpha", "g1"),
      makeProject("p2", "beta", "g2"),
      makeProject("p3", "orphan", null),
      makeProject("p4", "stale-group", "deleted-group")
    ];

    const sections = buildGroupedProjectSections(projects, groups, false);
    expect(sections.map((section) => section.id)).toEqual(["g1", "g2", UNGROUPED_SECTION_ID]);
    expect(sections[0]!.projects.map((p) => p.id)).toEqual(["p1"]);
    expect(sections[1]!.projects.map((p) => p.id)).toEqual(["p2"]);
    expect(sections[2]!.projects.map((p) => p.id)).toEqual(["p3", "p4"]);
  });

  it("omits the ungrouped section when every project belongs to a group", () => {
    const groups = [makeGroup("g1", "核心产品", 0)];
    const projects = [makeProject("p1", "alpha", "g1")];
    const sections = buildGroupedProjectSections(projects, groups, false);
    expect(sections.map((section) => section.id)).toEqual(["g1"]);
  });

  it("reorders group ids cleanly", () => {
    expect(reorderGroupIds(["g1", "g2", "g3"], "g3", "g1")).toEqual(["g3", "g1", "g2"]);
    expect(reorderGroupIds(["g1", "g2", "g3"], "g1", "g2")).toEqual(["g2", "g1", "g3"]);
    expect(reorderGroupIds(["g1", "g2"], "missing", "g1")).toEqual(["g1", "g2"]);
  });
});
