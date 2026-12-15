use super::*;
use crate::token::{Kw, Sym};

fn kinds(src: &str) -> Vec<TokenKind> {
    tokenize(src, 0).unwrap().into_iter().map(|t| t.kind).collect()
}

fn ident(s: &str) -> TokenKind {
    TokenKind::Ident(s.into())
}

#[test]
fn lexes_declaration() {
    assert_eq!(
        kinds("let x: i64 = 1_000 + 2.5e1; // hi"),
        vec![
            TokenKind::Kw(Kw::Let),
            ident("x"),
            TokenKind::Sym(Sym::Colon),
            ident("i64"),
            TokenKind::Sym(Sym::Assign),
            TokenKind::Int(1000),
            TokenKind::Sym(Sym::Plus),
            TokenKind::Float(25.0),
            TokenKind::Sym(Sym::Semi),
            TokenKind::Eof,
        ]
    );
}

#[test]
fn lexes_strings_hex_and_binary() {
    assert_eq!(
        kinds("\"a\\n\" 0xFF 0b1010"),
        vec![TokenKind::Str("a\n".into()), TokenKind::Int(255), TokenKind::Int(10), TokenKind::Eof]
    );
}

#[test]
fn lexes_operators_greedily() {
    use Sym::*;
    let syms: Vec<TokenKind> =
        [ShlEq, ShrEq, Arrow, DotDot, Dot, At, Amp, AndAnd, PipeEq, Tilde, Question].map(TokenKind::Sym).into();
    let mut want = syms;
    want.push(TokenKind::Eof);
    assert_eq!(kinds("<<= >>= -> .. . @ & && |= ~ ?"), want);
}

#[test]
fn lexes_keywords_and_ranges() {
    assert_eq!(
        kinds("fn f() -> i32 { return 0..n; }")[..6],
        [
            TokenKind::Kw(Kw::Fn),
            ident("f"),
            TokenKind::Sym(Sym::LParen),
            TokenKind::Sym(Sym::RParen),
            TokenKind::Sym(Sym::Arrow),
            ident("i32"),
        ]
    );
    assert!(kinds("0..n").contains(&TokenKind::Sym(Sym::DotDot)));
}

#[test]
fn spans_carry_file_line_and_col() {
    let toks = tokenize("let\n  x", 3).unwrap();
    assert_eq!(toks[1].span, Span { file: 3, line: 2, col: 3 });
}

#[test]
fn reports_bad_char() {
    let e = tokenize("let $", 0).unwrap_err();
    assert_eq!((e.span.line, e.span.col), (1, 5));
}
