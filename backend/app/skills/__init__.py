"""Skill registry — Phase 1 skills + product teardown + huashu design."""
from app.skills.base import SkillDefinition
from app.skills.insight_miner import insight_miner_skill
from app.skills.prd_writer import prd_writer_skill
from app.skills.product_teardown import product_teardown_skill
from app.skills.huashu_design import huashu_design_skill

# All registered skills
ALL_SKILLS: list[SkillDefinition] = [
    insight_miner_skill,
    prd_writer_skill,
    product_teardown_skill,
    huashu_design_skill,
]

# Map skill name -> SkillDefinition for quick lookup
SKILL_MAP: dict[str, SkillDefinition] = {s.name: s for s in ALL_SKILLS}
