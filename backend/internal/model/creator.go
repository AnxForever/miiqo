package model

// CreatorPage 的署名和简介独立于登录资料，默认仅本人可见。
type CreatorPage struct {
	BaseModel
	UserID     uint64 `gorm:"not null;uniqueIndex"`
	Name       string `gorm:"size:64;not null"`
	Bio        string `gorm:"size:500;not null"`
	Public     bool   `gorm:"not null;default:false"`
	ShowAvatar bool   `gorm:"not null;default:false"`
	Revision   uint64 `gorm:"not null"`
}

// TableName returns the creator page table name.
func (CreatorPage) TableName() string { return "creator_pages" }

// CreatorWork 只引用作者选中的成品。提示词是用户主动填写并允许公开的文本。
type CreatorWork struct {
	BaseModel
	UserID      uint64 `gorm:"not null;uniqueIndex:uk_creator_work_asset,priority:1,where:deleted_at IS NULL"`
	AssetID     uint64 `gorm:"not null;uniqueIndex:uk_creator_work_asset,priority:2,where:deleted_at IS NULL"`
	Title       string `gorm:"size:100;not null"`
	Description string `gorm:"size:800;not null"`
	Prompt      string `gorm:"type:text;not null"`
	Public      bool   `gorm:"not null;default:false"`
	Cover       bool   `gorm:"not null;default:false"`
	AllowRemix  bool   `gorm:"not null;default:false"`
	Featured    bool   `gorm:"not null;default:false"`
}

// TableName returns the creator work table name.
func (CreatorWork) TableName() string { return "creator_works" }

// CreatorDraft 保存一份完整作品集，版本由上次读取返回。
type CreatorDraft struct {
	Revision   uint64             `json:"revision"`
	Name       string             `json:"name" binding:"required,max=64" label:"署名"`
	Bio        string             `json:"bio" binding:"max=500" label:"简介"`
	Public     bool               `json:"public"`
	ShowAvatar bool               `json:"show_avatar"`
	Works      []CreatorWorkDraft `json:"works" binding:"required,dive" label:"作品"`
}

// CreatorWorkDraft 输入不接受 URL、作者编号和精选状态。
type CreatorWorkDraft struct {
	AssetID     uint64 `json:"asset_id,string" binding:"required" label:"素材"`
	Title       string `json:"title" binding:"required,max=100" label:"标题"`
	Description string `json:"description" binding:"max=800" label:"作品说明"`
	Prompt      string `json:"prompt" binding:"max=20000" label:"公开提示词"`
	Public      bool   `json:"public"`
	Cover       bool   `json:"cover"`
	AllowRemix  bool   `json:"allow_remix"`
}

// CreatorPageView 公开响应只含展示内容。本人编辑时额外提供版本和所选素材编号。
type CreatorPageView struct {
	ID         string            `json:"id"`
	Name       string            `json:"name"`
	Bio        string            `json:"bio"`
	AvatarURL  string            `json:"avatar_url,omitempty"`
	ShowAvatar bool              `json:"show_avatar"`
	Public     bool              `json:"public"`
	Revision   uint64            `json:"revision,omitempty"`
	Works      []CreatorWorkView `json:"works"`
}

// CreatorWorkView is the public or editable representation of a creator work.
type CreatorWorkView struct {
	ID          string `json:"id"`
	AuthorID    string `json:"author_id"`
	Author      string `json:"author"`
	AssetID     string `json:"asset_id,omitempty"`
	Kind        string `json:"kind"`
	Src         string `json:"src"`
	Title       string `json:"title"`
	Description string `json:"description"`
	Prompt      string `json:"prompt,omitempty"`
	Public      bool   `json:"public"`
	Cover       bool   `json:"cover"`
	AllowRemix  bool   `json:"allow_remix"`
	Featured    bool   `json:"featured"`
}
