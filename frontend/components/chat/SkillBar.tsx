"use client";

import { Pickaxe, FileText, Sparkles, Search, Palette } from "lucide-react";
import { useAppStore, SkillInfo } from "@/lib/store";
import { cn } from "@/lib/utils";

const ICON_MAP: Record<string, React.ReactNode> = {
  pickaxe: <Pickaxe className="w-3 h-3" />,
  "file-text": <FileText className="w-3 h-3" />,
  sparkles: <Sparkles className="w-3 h-3" />,
  search: <Search className="w-3 h-3" />,
  palette: <Palette className="w-3 h-3" />,
};

const SKILL_HINTS: Record<string, string> = {
  "insight-miner": "挖掘痛点",
  "prd-writer": "写PRD",
  "product-teardown": "拆解产品",
  "huashu-design": "生成原型",
};

const DEFAULT_SKILLS: SkillInfo[] = [
  {
    name: "insight-miner",
    display_name: "洞察矿工",
    description: "在社交媒体上挖掘用户痛点",
    triggers: ["挖掘", "痛点"],
    icon: "pickaxe",
  },
  {
    name: "prd-writer",
    display_name: "PRD写作者",
    description: "撰写正式AI产品需求文档",
    triggers: ["PRD", "需求文档"],
    icon: "file-text",
  },
  {
    name: "product-teardown",
    display_name: "产品拆解",
    description: "六层框架逆向还原AI产品架构",
    triggers: ["拆解", "分析"],
    icon: "search",
  },
  {
    name: "huashu-design",
    display_name: "画书设计",
    description: "从PRD文档生成高保真HTML产品原型",
    triggers: ["原型", "设计"],
    icon: "palette",
  },
];

export default function SkillBar() {
  const skills = useAppStore((s) => s.skills);
  const currentSessionId = useAppStore((s) => s.currentSessionId);
  const setLastClickedSkill = useAppStore((s) => s.setLastClickedSkill);

  const displaySkills = skills.length > 0 ? skills : DEFAULT_SKILLS;

  if (!currentSessionId) return null;

  const handleSkillClick = (skill: SkillInfo) => {
    const triggerText = skill.triggers[0] || skill.display_name;
    // Pass trigger text so ChatInput can update its controlled state
    setLastClickedSkill(skill.name, triggerText);
    // Also set DOM value for immediate feedback before React re-render
    const input = document.querySelector("textarea") as HTMLTextAreaElement;
    if (input) {
      input.value = triggerText;
      input.focus();
    }
  };

  return (
    <div className="flex items-center gap-1.5 px-4 py-2 flex-wrap border-b border-border-thin/50">
      <span className="text-[10px] text-text-muted mr-1.5 uppercase tracking-[0.06em] font-semibold shrink-0">
        快捷技能
      </span>
      {displaySkills.map((skill: SkillInfo) => (
        <button
          key={skill.name}
          onClick={() => handleSkillClick(skill)}
          className={cn(
            "flex items-center gap-1.5 pl-2 pr-2.5 py-1 rounded-full text-[11px] font-medium",
            "bg-bg-cream text-text-secondary hover:bg-accent-bg hover:text-accent",
            "border border-border-thin hover:border-accent/30",
            "transition-all duration-200"
          )}
          title={skill.description}
        >
          <span className="opacity-60">
            {ICON_MAP[skill.icon] || <Sparkles className="w-3 h-3" />}
          </span>
          <span>{skill.display_name}</span>
          <span className="text-text-muted text-[9px] opacity-50">
            {SKILL_HINTS[skill.name] || ""}
          </span>
        </button>
      ))}
    </div>
  );
}
