// Package calc: серверная математика тендера (паритет с js/calc.js).
// Сейчас — только сводка по группам для GET /api/groups.
package calc

// Offer — предложение контрагента по позиции (нужна только цена).
type Offer struct {
	Price float64 `json:"price"`
}

// Position — минимальный срез позиции состояния для расчёта групп.
type Position struct {
	ID      string           `json:"id"`
	Section string           `json:"section"`
	Name    string           `json:"name"`
	Qty     float64          `json:"qty"`
	GroupID string           `json:"group_id"`
	Offers  map[string]Offer `json:"offers"`
}

// Contractor — минимальный срез контрагента (порядок важен для best).
type Contractor struct {
	ID string `json:"id"`
}

// State — то, что нужно группам из kv_state.
type State struct {
	Contractors []Contractor `json:"contractors"`
	Positions   []Position   `json:"positions"`
}

// Best — контрагент с минимальным значением строки.
type Best struct {
	Cid   string  `json:"cid"`
	Total float64 `json:"total"`
}

// Group — элемент сводки, форма совпадает с groupCalc из js/calc.js.
type Group struct {
	ID          string             `json:"id"`
	PositionIDs []string           `json:"positionIds"`
	Names       []string           `json:"names"`
	Per         map[string]*float64 `json:"per"`
	Best        *Best              `json:"best"`
}

type line struct {
	isGroup   bool
	groupID   string
	positions []Position
}

// positionValue: товары/услуги положительные, скидки отрицательные;
// nil = нет валидного предложения (как null в js).
func positionValue(p Position, cid string) *float64 {
	o, ok := p.Offers[cid]
	if !ok || p.Qty <= 0 {
		return nil
	}
	if p.Section == "discounts" {
		if o.Price >= 0 {
			v := -(p.Qty * o.Price)
			return &v
		}
		return nil
	}
	if o.Price > 0 {
		v := p.Qty * o.Price
		return &v
	}
	return nil
}

// collectLines: позиции с одинаковым group_id (кроме скидок) сливаются в группу;
// группа из одной позиции вырождается в обычную позицию.
func collectLines(state State) []line {
	byGroup := map[string]*line{}
	var lines []line
	for _, p := range state.Positions {
		if p.GroupID != "" && p.Section != "discounts" {
			if l, ok := byGroup[p.GroupID]; ok {
				l.positions = append(l.positions, p)
			} else {
				l := &line{isGroup: true, groupID: p.GroupID, positions: []Position{p}}
				byGroup[p.GroupID] = l
				lines = append(lines, *l)
				// держим указатель актуальным: заменяем элемент ниже
				idx := len(lines) - 1
				byGroup[p.GroupID] = &lines[idx]
			}
		} else {
			lines = append(lines, line{positions: []Position{p}})
		}
	}
	// повторный проход по указателям групп, чтобы собрать все позиции
	for i := range lines {
		if lines[i].isGroup {
			if l, ok := byGroup[lines[i].groupID]; ok && len(l.positions) > len(lines[i].positions) {
				lines[i].positions = l.positions
			}
		}
	}
	out := make([]line, 0, len(lines))
	for _, l := range lines {
		if l.isGroup && len(l.positions) == 1 {
			out = append(out, line{positions: l.positions})
		} else {
			out = append(out, l)
		}
	}
	return out
}

// lineValue: у группы — минимум по аналогам; nil, если валидных нет.
func lineValue(l line, cid string) *float64 {
	if !l.isGroup {
		return positionValue(l.positions[0], cid)
	}
	var best *float64
	for _, p := range l.positions {
		if v := positionValue(p, cid); v != nil && (best == nil || *v < *best) {
			best = v
		}
	}
	return best
}

// Groups — сводка по группам (паритет с groupCalc).
func Groups(state State) []Group {
	groups := []Group{}
	for _, l := range collectLines(state) {
		if !l.isGroup {
			continue
		}
		g := Group{
			ID:          l.groupID,
			PositionIDs: make([]string, 0, len(l.positions)),
			Names:       make([]string, 0, len(l.positions)),
			Per:         map[string]*float64{},
		}
		for _, p := range l.positions {
			g.PositionIDs = append(g.PositionIDs, p.ID)
			g.Names = append(g.Names, p.Name)
		}
		var bestVal *float64
		var bestCid string
		for _, ctr := range state.Contractors {
			v := lineValue(l, ctr.ID)
			g.Per[ctr.ID] = v
			if v != nil && (bestVal == nil || *v < *bestVal) {
				bestVal, bestCid = v, ctr.ID
			}
		}
		if bestVal != nil {
			g.Best = &Best{Cid: bestCid, Total: *bestVal}
		}
		groups = append(groups, g)
	}
	return groups
}