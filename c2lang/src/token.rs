//! Token definitions shared by the lexer and parser.

/// A position in the source: file id (see `SourceMap`), 1-based line and column.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Hash)]
pub struct Span {
    pub file: u32,
    pub line: u32,
    pub col: u32,
}

#[derive(Debug, Clone, PartialEq)]
pub enum TokenKind {
    Int(u64),
    Float(f64),
    Str(String),
    Ident(String),
    Kw(Kw),
    Sym(Sym),
    Eof,
}

/// Reserved words. (`parallel`, `simd`, `reduce`, `tensor`, `launch`, ... are contextual.)
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kw {
    Let,
    Var,
    As,
    For,
    In,
    True,
    False,
    Fn,
    If,
    Else,
    While,
    Break,
    Continue,
    Return,
    Struct,
    Import,
    Extern,
    Const,
    Inline,
}

pub const KEYWORDS: &[(&str, Kw)] = &[
    ("let", Kw::Let),
    ("var", Kw::Var),
    ("as", Kw::As),
    ("for", Kw::For),
    ("in", Kw::In),
    ("true", Kw::True),
    ("false", Kw::False),
    ("fn", Kw::Fn),
    ("if", Kw::If),
    ("else", Kw::Else),
    ("while", Kw::While),
    ("break", Kw::Break),
    ("continue", Kw::Continue),
    ("return", Kw::Return),
    ("struct", Kw::Struct),
    ("import", Kw::Import),
    ("extern", Kw::Extern),
    ("const", Kw::Const),
    ("inline", Kw::Inline),
];

/// Punctuation and operators.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Sym {
    LParen,
    RParen,
    LBracket,
    RBracket,
    LBrace,
    RBrace,
    Comma,
    Semi,
    Colon,
    Dot,
    DotDot,
    Arrow,
    Question,
    At,
    Plus,
    Minus,
    Star,
    Slash,
    Percent,
    Amp,
    Pipe,
    Caret,
    Tilde,
    Shl,
    Shr,
    Bang,
    Assign,
    PlusEq,
    MinusEq,
    StarEq,
    SlashEq,
    PercentEq,
    AmpEq,
    PipeEq,
    CaretEq,
    ShlEq,
    ShrEq,
    EqEq,
    NotEq,
    Lt,
    LtEq,
    Gt,
    GtEq,
    AndAnd,
    OrOr,
}

/// Operator spellings, longest first so the lexer can match greedily.
pub const SYMBOLS: &[(&str, Sym)] = &[
    ("<<=", Sym::ShlEq),
    (">>=", Sym::ShrEq),
    ("..", Sym::DotDot),
    ("->", Sym::Arrow),
    ("+=", Sym::PlusEq),
    ("-=", Sym::MinusEq),
    ("*=", Sym::StarEq),
    ("/=", Sym::SlashEq),
    ("%=", Sym::PercentEq),
    ("&=", Sym::AmpEq),
    ("|=", Sym::PipeEq),
    ("^=", Sym::CaretEq),
    ("<<", Sym::Shl),
    (">>", Sym::Shr),
    ("==", Sym::EqEq),
    ("!=", Sym::NotEq),
    ("<=", Sym::LtEq),
    (">=", Sym::GtEq),
    ("&&", Sym::AndAnd),
    ("||", Sym::OrOr),
    ("(", Sym::LParen),
    (")", Sym::RParen),
    ("[", Sym::LBracket),
    ("]", Sym::RBracket),
    ("{", Sym::LBrace),
    ("}", Sym::RBrace),
    (",", Sym::Comma),
    (";", Sym::Semi),
    (":", Sym::Colon),
    (".", Sym::Dot),
    ("?", Sym::Question),
    ("@", Sym::At),
    ("+", Sym::Plus),
    ("-", Sym::Minus),
    ("*", Sym::Star),
    ("/", Sym::Slash),
    ("%", Sym::Percent),
    ("&", Sym::Amp),
    ("|", Sym::Pipe),
    ("^", Sym::Caret),
    ("~", Sym::Tilde),
    ("!", Sym::Bang),
    ("=", Sym::Assign),
    ("<", Sym::Lt),
    (">", Sym::Gt),
];

impl TokenKind {
    /// Human readable description used in error messages.
    pub fn describe(&self) -> String {
        match self {
            TokenKind::Int(v) => format!("integer `{v}`"),
            TokenKind::Float(v) => format!("float `{v}`"),
            TokenKind::Str(_) => "string literal".into(),
            TokenKind::Ident(n) => format!("identifier `{n}`"),
            TokenKind::Kw(k) => {
                let word = KEYWORDS.iter().find(|(_, kw)| kw == k).map(|(w, _)| *w).unwrap_or("?");
                format!("keyword `{word}`")
            }
            TokenKind::Sym(s) => format!("`{}`", sym_text(*s)),
            TokenKind::Eof => "end of file".into(),
        }
    }
}

pub fn sym_text(s: Sym) -> &'static str {
    SYMBOLS.iter().find(|(_, sym)| *sym == s).map(|(t, _)| *t).unwrap_or("?")
}

#[derive(Debug, Clone, PartialEq)]
pub struct Token {
    pub kind: TokenKind,
    pub span: Span,
}
