package calc

import (
	"testing"
)

func TestGroupsEmpty(t *testing.T) {
	state := State{Contractors: []Contractor{}, Positions: []Position{}}
	groups := Groups(state)
	if len(groups) != 0 {
		t.Errorf("expected 0 groups, got %d", len(groups))
	}
}

func TestGroupsSinglePosition(t *testing.T) {
	state := State{
		Contractors: []Contractor{{ID: "c1"}, {ID: "c2"}},
		Positions: []Position{
			{ID: "p1", Section: "components", Name: "Корпус", Qty: 1, Offers: map[string]Offer{
				"c1": {Price: 3099}, "c2": {Price: 2580},
			}},
		},
	}
	groups := Groups(state)
	if len(groups) != 0 {
		t.Errorf("expected 0 groups (single position), got %d", len(groups))
	}
}

func TestGroupsOneGroup(t *testing.T) {
	state := State{
		Contractors: []Contractor{{ID: "c1"}, {ID: "c2"}},
		Positions: []Position{
			{ID: "p1", Section: "components", Name: "Корпус", Qty: 1, GroupID: "grp-a", Offers: map[string]Offer{
				"c1": {Price: 3099}, "c2": {Price: 2580},
			}},
			{ID: "p2", Section: "components", Name: "Корпус ATX", Qty: 1, GroupID: "grp-a", Offers: map[string]Offer{
				"c1": {Price: 3200},
			}},
		},
	}
	groups := Groups(state)
	if len(groups) != 1 {
		t.Fatalf("expected 1 group, got %d", len(groups))
	}
	g := groups[0]
	if g.ID != "grp-a" {
		t.Errorf("expected group id grp-a, got %s", g.ID)
	}
	if len(g.PositionIDs) != 2 {
		t.Errorf("expected 2 positions, got %d", len(g.PositionIDs))
	}
	if g.Best == nil || g.Best.Cid != "c2" || g.Best.Total != 2580 {
		t.Errorf("expected best c2 with total 2580, got %+v", g.Best)
	}
	if g.Per["c1"] == nil || *g.Per["c1"] != 3099 {
		t.Errorf("expected per c1 = 3099, got %v", g.Per["c1"])
	}
	if g.Per["c2"] == nil || *g.Per["c2"] != 2580 {
		t.Errorf("expected per c2 = 2580, got %v", g.Per["c2"])
	}
}

func TestGroupsDiscountsNotGrouped(t *testing.T) {
	state := State{
		Contractors: []Contractor{{ID: "c1"}},
		Positions: []Position{
			{ID: "p1", Section: "discounts", Name: "Скидка", Qty: 1, GroupID: "grp-a", Offers: map[string]Offer{
				"c1": {Price: 100},
			}},
			{ID: "p2", Section: "components", Name: "Корпус", Qty: 1, GroupID: "grp-a", Offers: map[string]Offer{
				"c1": {Price: 3000},
			}},
			{ID: "p3", Section: "components", Name: "Кулер", Qty: 1, GroupID: "grp-a", Offers: map[string]Offer{
				"c1": {Price: 500},
			}},
		},
	}
	groups := Groups(state)
	// Скидка не группируется, поэтому grp-a содержит только p2 и p3
	if len(groups) != 1 {
		t.Fatalf("expected 1 group, got %d", len(groups))
	}
	g := groups[0]
	if len(g.PositionIDs) != 2 {
		t.Errorf("expected group with p2 and p3, got %v", g.PositionIDs)
	}
}