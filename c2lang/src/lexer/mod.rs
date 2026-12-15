//! Lexer: turns C// source text into a vector of tokens.

#[cfg(test)]
mod tests;

use crate::diagnostics::{err, Result};
use crate::token::{Span, Token, TokenKind, KEYWORDS, SYMBOLS};

pub struct Lexer {
    chars: Vec<char>,
    pos: usize,
    file: u32,
    line: u32,
    col: u32,
}

pub fn tokenize(src: &str, file: u32) -> Result<Vec<Token>> {
    Lexer { chars: src.chars().collect(), pos: 0, file, line: 1, col: 1 }.run()
}

impl Lexer {
    fn run(mut self) -> Result<Vec<Token>> {
        let mut tokens = Vec::new();
        loop {
            self.skip_trivia()?;
            let span = self.span();
            let Some(c) = self.peek() else {
                tokens.push(Token { kind: TokenKind::Eof, span });
                return Ok(tokens);
            };
            let kind = if c.is_ascii_digit() {
                self.number(span)?
            } else if c.is_alphabetic() || c == '_' {
                self.ident()
            } else if c == '"' {
                self.string(span)?
            } else {
                self.symbol(span)?
            };
            tokens.push(Token { kind, span });
        }
    }

    fn span(&self) -> Span {
        Span { file: self.file, line: self.line, col: self.col }
    }

    fn peek(&self) -> Option<char> {
        self.chars.get(self.pos).copied()
    }

    fn peek_at(&self, offset: usize) -> Option<char> {
        self.chars.get(self.pos + offset).copied()
    }

    fn bump(&mut self) -> Option<char> {
        let c = self.peek()?;
        self.pos += 1;
        if c == '\n' {
            self.line += 1;
            self.col = 1;
        } else {
            self.col += 1;
        }
        Some(c)
    }

    /// Skips whitespace, `// line` comments and `/* block */` comments.
    fn skip_trivia(&mut self) -> Result<()> {
        loop {
            match (self.peek(), self.peek_at(1)) {
                (Some(c), _) if c.is_whitespace() => {
                    self.bump();
                }
                (Some('/'), Some('/')) => {
                    while self.peek().is_some_and(|c| c != '\n') {
                        self.bump();
                    }
                }
                (Some('/'), Some('*')) => {
                    let start = self.span();
                    self.bump();
                    self.bump();
                    loop {
                        match (self.peek(), self.peek_at(1)) {
                            (Some('*'), Some('/')) => {
                                self.bump();
                                self.bump();
                                break;
                            }
                            (Some(_), _) => {
                                self.bump();
                            }
                            (None, _) => return err("unterminated block comment", start),
                        }
                    }
                }
                _ => return Ok(()),
            }
        }
    }

    fn take_while(&mut self, pred: impl Fn(char) -> bool) -> String {
        let mut s = String::new();
        while let Some(c) = self.peek().filter(|c| pred(*c)) {
            s.push(c);
            self.bump();
        }
        s
    }

    fn number(&mut self, span: Span) -> Result<TokenKind> {
        let radix = match (self.peek(), self.peek_at(1)) {
            (Some('0'), Some('x' | 'X')) => 16,
            (Some('0'), Some('b' | 'B')) => 2,
            _ => 10,
        };
        if radix != 10 {
            self.bump();
            self.bump();
            let digits = self.take_while(|c| c.is_ascii_hexdigit() || c == '_');
            return match u64::from_str_radix(&digits.replace('_', ""), radix) {
                Ok(v) => Ok(TokenKind::Int(v)),
                Err(_) => err(format!("invalid base-{radix} literal"), span),
            };
        }
        let mut text = self.take_while(|c| c.is_ascii_digit() || c == '_');
        let mut is_float = false;
        if self.peek() == Some('.') && self.peek_at(1).is_some_and(|c| c.is_ascii_digit()) {
            is_float = true;
            self.bump();
            text.push('.');
            text.push_str(&self.take_while(|c| c.is_ascii_digit() || c == '_'));
        }
        if matches!(self.peek(), Some('e' | 'E')) {
            let digit_at = if matches!(self.peek_at(1), Some('+' | '-')) { 2 } else { 1 };
            if self.peek_at(digit_at).is_some_and(|c| c.is_ascii_digit()) {
                is_float = true;
                for _ in 0..digit_at {
                    text.push(self.bump().unwrap());
                }
                text.push_str(&self.take_while(|c| c.is_ascii_digit()));
            }
        }
        let clean = text.replace('_', "");
        if is_float {
            clean.parse().map(TokenKind::Float).or_else(|_| err("invalid float literal", span))
        } else {
            clean.parse().map(TokenKind::Int).or_else(|_| err("integer literal too large", span))
        }
    }

    fn ident(&mut self) -> TokenKind {
        let word = self.take_while(|c| c.is_alphanumeric() || c == '_');
        match KEYWORDS.iter().find(|(w, _)| *w == word) {
            Some((_, kw)) => TokenKind::Kw(*kw),
            None => TokenKind::Ident(word),
        }
    }

    fn string(&mut self, span: Span) -> Result<TokenKind> {
        self.bump(); // opening quote
        let mut s = String::new();
        loop {
            match self.bump() {
                None | Some('\n') => return err("unterminated string literal", span),
                Some('"') => return Ok(TokenKind::Str(s)),
                Some('\\') => {
                    let esc_span = self.span();
                    s.push(match self.bump() {
                        Some('n') => '\n',
                        Some('t') => '\t',
                        Some('r') => '\r',
                        Some('0') => '\0',
                        Some('\\') => '\\',
                        Some('"') => '"',
                        _ => return err("unknown escape sequence", esc_span),
                    });
                }
                Some(c) => s.push(c),
            }
        }
    }

    fn symbol(&mut self, span: Span) -> Result<TokenKind> {
        for (text, sym) in SYMBOLS {
            let matches = text.chars().enumerate().all(|(i, c)| self.peek_at(i) == Some(c));
            if matches {
                for _ in 0..text.len() {
                    self.bump();
                }
                return Ok(TokenKind::Sym(*sym));
            }
        }
        err(format!("unexpected character `{}`", self.peek().unwrap()), span)
    }
}
